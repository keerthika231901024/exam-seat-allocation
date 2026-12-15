import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { HttpError, forbidden, unauthorized } from '../lib/errors.js';
import { randomToken, safeEqual, sha256 } from '../lib/security.js';

const secure = config.session.secureCookies;
// "__Host-" cookies are bound to this exact host, HTTPS-only and path=/.
export const SESSION_COOKIE = secure ? '__Host-sid' : 'sid';
export const CSRF_COOKIE = secure ? '__Host-xsrf' : 'xsrf';
export const CSRF_HEADER = 'x-csrf-token';

const baseCookie = { secure, path: '/' };

// ------------------------------------------------------------- sessions --

export function createSession(req, res, user) {
  const db = getDb();
  const token = randomToken(32);
  const now = new Date();
  const expires = new Date(now.getTime() + config.session.ttlHours * 3600 * 1000);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString());
  // Rotate: a new login always starts a fresh session id.
  const old = req.cookies?.[SESSION_COOKIE];
  if (old) db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(old));
  db.prepare(
    `INSERT INTO sessions (id_hash, user_id, csrf_token, ip, user_agent, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(sha256(token), user.id, randomToken(16), req.ip || '', String(req.get('user-agent') || '').slice(0, 300), now.toISOString(), now.toISOString(), expires.toISOString());
  db.prepare('UPDATE users SET last_login_at = ?, failed_logins = 0, locked_until = NULL WHERE id = ?').run(now.toISOString(), user.id);
  res.cookie(SESSION_COOKIE, token, { ...baseCookie, httpOnly: true, sameSite: 'lax', expires });
}

export function destroySession(req, res) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) getDb().prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(token));
  res.clearCookie(SESSION_COOKIE, { ...baseCookie, httpOnly: true, sameSite: 'lax' });
}

export const destroyAllSessions = (userId) => getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);

/** Attach req.user when a valid session cookie is present. */
export function loadSession(req, res, next) {
  req.user = null;
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next();
  const db = getDb();
  const now = new Date();
  const row = db
    .prepare(
      `SELECT s.id_hash, s.last_seen_at, s.expires_at,
              u.id, u.email, u.name, u.role, u.is_active, u.faculty_id, u.student_id, u.email_verified_at, u.must_change_password
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id_hash = ?`,
    )
    .get(sha256(token));
  const idleLimit = new Date(now.getTime() - config.session.idleMinutes * 60000).toISOString();
  if (!row || row.expires_at <= now.toISOString() || row.last_seen_at < idleLimit || !row.is_active || !row.email_verified_at) {
    if (row) db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(row.id_hash);
    res.clearCookie(SESSION_COOKIE, { ...baseCookie, httpOnly: true, sameSite: 'lax' });
    return next();
  }
  if (now - new Date(row.last_seen_at) > 60000) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?').run(now.toISOString(), row.id_hash);
  }
  req.user = {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    facultyRecordId: row.faculty_id,
    studentRecordId: row.student_id,
    mustChangePassword: !!row.must_change_password,
  };
  next();
}

/** Until a temporary password is changed, only the auth endpoints may be used. */
export function requirePasswordChanged(req, res, next) {
  if (req.user?.mustChangePassword && !req.path.startsWith('/auth/') && req.path !== '/health') {
    return next(new HttpError(403, 'Please change your temporary password before continuing.', { code: 'PASSWORD_CHANGE_REQUIRED' }));
  }
  next();
}

export const requireAuth = (req, res, next) => (req.user ? next() : next(unauthorized()));

export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };

// ----------------------------------------------------------------- CSRF --
// Double-submit cookie: the SPA reads the (non-httpOnly) CSRF cookie and echoes
// it in a header. A cross-site page can neither read the cookie nor set the
// header, and the Origin check below blocks cross-site form posts as well.

export function issueCsrfCookie(req, res, next) {
  if (!req.cookies?.[CSRF_COOKIE]) {
    const token = randomToken(24);
    res.cookie(CSRF_COOKIE, token, { ...baseCookie, httpOnly: false, sameSite: 'strict' });
    req.cookies[CSRF_COOKIE] = token;
  }
  next();
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function verifyCsrf(req, res, next) {
  if (SAFE.has(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    const self = `${req.protocol}://${req.get('host')}`;
    if (origin !== config.appOrigin && origin !== self) return next(forbidden('Cross-site request blocked.'));
  }
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.get(CSRF_HEADER);
  if (!cookie || !header || !safeEqual(cookie, header)) {
    return next(forbidden('Your security token has expired. Please refresh the page and try again.'));
  }
  next();
}
