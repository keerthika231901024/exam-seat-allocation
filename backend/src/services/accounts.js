// Account rules. There is no public sign-up: the administrator is created on the
// server (npm run create-admin); staff and student logins are created by the
// administrator / staff with a temporary password that must be changed at first sign-in.
import { getDb } from '../db/index.js';
import { badRequest, conflict, forbidden } from '../lib/errors.js';
import { addMinutes, newId, nowIso, randomToken, sha256 } from '../lib/security.js';
import { destroyAllSessions } from '../middleware/auth.js';

export const ROLE_LABEL = { admin: 'Admin', faculty: 'Staff', student: 'Student' };

export const findUserByEmail = (email) => getDb().prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email);

/** Public description of the signed-in user. */
export function publicUser(u) {
  const db = getDb();
  const out = {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    mustChangePassword: !!(u.must_change_password ?? u.mustChangePassword),
  };
  const facultyId = u.faculty_id ?? u.facultyRecordId;
  const studentId = u.student_id ?? u.studentRecordId;
  if (facultyId) out.facultyId = db.prepare('SELECT faculty_code FROM faculty WHERE id = ?').get(facultyId)?.faculty_code;
  if (studentId) out.regNo = db.prepare('SELECT reg_no FROM students WHERE id = ?').get(studentId)?.reg_no;
  return out;
}

/** Make sure a faculty/student account is still backed by its record. */
export function assertRecordStillLinked(user) {
  const db = getDb();
  if (user.role === 'faculty' && !db.prepare('SELECT 1 FROM faculty WHERE id = ?').get(user.faculty_id)) throw forbidden('Your staff access has been removed.');
  if (user.role === 'student' && !db.prepare('SELECT 1 FROM students WHERE id = ?').get(user.student_id)) throw forbidden('Your student record has been removed.');
}

/**
 * Create or update the login of a faculty/student record.
 *  - passwordHash given: (re)set a temporary password the person must change at first sign-in.
 *  - passwordHash null: only keep email/name in step (no login is created).
 * Must run inside a transaction.
 */
export function syncRecordLogin({ role, recordId, email, name, passwordHash = null }) {
  const db = getDb();
  const col = role === 'faculty' ? 'faculty_id' : 'student_id';
  const now = nowIso();
  const user = db.prepare(`SELECT * FROM users WHERE ${col} = ?`).get(recordId);

  if (!email) {
    if (passwordHash) throw badRequest('Enter an email address to create a login.', { fields: { email: 'Required for a login.' } });
    if (user) db.prepare('DELETE FROM users WHERE id = ?').run(user.id); // no email → no login
    return;
  }
  const other = findUserByEmail(email);
  if (other && other.id !== user?.id) throw conflict('This email already belongs to another login.', { fields: { email: 'Email already in use.' } });

  if (user) {
    const emailChanged = user.email.toLowerCase() !== email.toLowerCase();
    db.prepare(
      `UPDATE users SET email = ?, name = ?, updated_at = ?,
              password_hash = COALESCE(?, password_hash),
              must_change_password = CASE WHEN ? IS NULL THEN must_change_password ELSE 1 END,
              failed_logins = CASE WHEN ? IS NULL THEN failed_logins ELSE 0 END,
              locked_until = CASE WHEN ? IS NULL THEN locked_until ELSE NULL END,
              email_verified_at = COALESCE(email_verified_at, ?), google_sub = NULL
        WHERE id = ?`,
    ).run(email, name, now, passwordHash, passwordHash, passwordHash, passwordHash, now, user.id);
    if (passwordHash || emailChanged) destroyAllSessions(user.id); // new credentials → sign out everywhere
    return;
  }
  if (!passwordHash) return;
  db.prepare(
    `INSERT INTO users (id, email, name, role, password_hash, email_verified_at, must_change_password, ${col}, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
  ).run(newId('usr'), email, name, role, passwordHash, now, recordId, now, now);
}

// ------------------------------------------------------------ one-time tokens --

export function issueToken(userId, purpose, minutes) {
  const db = getDb();
  const token = randomToken(32);
  db.prepare('UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL').run(nowIso(), userId, purpose);
  db.prepare('INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    newId('tok'),
    userId,
    purpose,
    sha256(token),
    addMinutes(minutes),
    nowIso(),
  );
  return token;
}

/** Mark a token used and return its user id; throws if invalid/expired/used. */
export function consumeToken(token, purpose) {
  const db = getDb();
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) throw badRequest('This link is invalid.');
  const row = db.prepare('SELECT * FROM auth_tokens WHERE token_hash = ? AND purpose = ?').get(sha256(token), purpose);
  if (!row || row.used_at) throw badRequest('This link is invalid or has already been used.');
  if (row.expires_at < nowIso()) throw badRequest('This link has expired. Please request a new one.');
  db.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ?').run(nowIso(), row.id);
  return row.user_id;
}

export function recentlyIssued(userId, purpose, seconds) {
  const since = new Date(Date.now() - seconds * 1000).toISOString();
  return !!getDb().prepare('SELECT 1 FROM auth_tokens WHERE user_id = ? AND purpose = ? AND created_at > ?').get(userId, purpose, since);
}
