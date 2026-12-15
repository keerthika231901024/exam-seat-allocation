import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { HttpError, badRequest, forbidden, unauthorized } from '../lib/errors.js';
import { sendPasswordResetEmail } from '../lib/mailer.js';
import { burnPasswordCheck, hashPassword, nowIso, verifyPassword } from '../lib/security.js';
import { email as emailSchema, parse, password as passwordSchema } from '../lib/validate.js';
import { createSession, destroyAllSessions, destroySession } from '../middleware/auth.js';
import { ROLE_LABEL, assertRecordStillLinked, consumeToken, findUserByEmail, issueToken, publicUser, recentlyIssued } from '../services/accounts.js';

const router = Router();
const role = z.enum(['admin', 'faculty', 'student'], { error: 'Unknown portal.' });

// ---------------------------------------------------------- rate limiting --
const limitHandler = (req, res) => res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
const ipKey = (req) => ipKeyGenerator(req.ip || '');
const scale = config.isTest ? 100 : 1;

// Per IP + email, and per IP overall, so neither one account nor many accounts can be brute-forced.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10 * scale,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKey(req)}|${String(req.body?.email || '').toLowerCase().slice(0, 254)}`,
  handler: limitHandler,
});
const ipLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50 * scale, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: ipKey, handler: limitHandler });
const emailLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10 * scale, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: ipKey, handler: limitHandler });

// ------------------------------------------------------------------- me --
router.get('/me', (req, res) => {
  res.json({ user: req.user ? publicUser(req.user) : null, emailReset: config.mail.enabled });
});

// ---------------------------------------------------------------- login --
router.post('/login', ipLimiter, loginLimiter, async (req, res) => {
  const body = parse(z.object({ role, email: emailSchema, password: z.string().min(1, 'Password is required.').max(128) }), req.body);
  const db = getDb();
  const user = findUserByEmail(body.email);
  const invalid = new HttpError(401, 'Invalid email or password.');

  if (!user || !user.password_hash) {
    await burnPasswordCheck(body.password);
    throw invalid;
  }
  if (user.locked_until && user.locked_until > nowIso()) {
    const mins = Math.ceil((new Date(user.locked_until) - Date.now()) / 60000);
    throw new HttpError(429, `Too many failed attempts. This account is locked for ${mins} more minute(s).`);
  }
  if (!(await verifyPassword(body.password, user.password_hash))) {
    const failed = user.failed_logins + 1;
    const lock = failed >= config.auth.maxFailedLogins ? new Date(Date.now() + config.auth.lockMinutes * 60000).toISOString() : null;
    db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(lock ? 0 : failed, lock, user.id);
    if (lock) throw new HttpError(429, `Too many failed attempts. This account is locked for ${config.auth.lockMinutes} minutes.`);
    throw invalid;
  }
  if (user.role !== body.role) {
    throw forbidden(`This is a ${ROLE_LABEL[user.role]} account. Please use the ${ROLE_LABEL[user.role]} login page.`);
  }
  if (!user.is_active) throw forbidden('This account has been disabled. Please contact the administrator.');
  assertRecordStillLinked(user);
  if (!user.email_verified_at) {
    // accounts are created by the administrator, who vouches for the email address
    db.prepare('UPDATE users SET email_verified_at = ? WHERE id = ?').run(nowIso(), user.id);
  }
  createSession(req, res, user);
  res.json({ user: publicUser(user) });
});

router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

// ------------------------------------------------------- change password --
router.post('/change-password', ipLimiter, async (req, res) => {
  if (!req.user) throw unauthorized();
  const body = parse(z.object({ currentPassword: z.string().min(1, 'Enter your current password.').max(128), newPassword: passwordSchema }), req.body);
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!(await verifyPassword(body.currentPassword, user.password_hash))) {
    throw badRequest('Your current password is incorrect.', { fields: { currentPassword: 'Incorrect password.' } });
  }
  if (body.currentPassword === body.newPassword) {
    throw badRequest('Choose a new password that is different from the current one.', { fields: { newPassword: 'Must be different.' } });
  }
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?').run(await hashPassword(body.newPassword), nowIso(), user.id);
  destroyAllSessions(user.id); // sign out every other device …
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  createSession(req, res, fresh); // … and keep this one signed in
  res.json({ ok: true, user: publicUser(fresh), message: 'Your password has been changed.' });
});

// -------------------------------------------------------- password reset --
router.post('/forgot-password', ipLimiter, emailLimiter, async (req, res) => {
  const { email } = parse(z.object({ email: emailSchema }), req.body);
  if (!config.mail.enabled && !config.isTest) {
    throw new HttpError(503, 'Password reset by email is not available. Please contact the administrator to reset your password.');
  }
  const user = findUserByEmail(email);
  // Same answer whether or not the account exists (no account enumeration).
  if (user && user.is_active && !recentlyIssued(user.id, 'reset_password', 60)) {
    await sendPasswordResetEmail(user, issueToken(user.id, 'reset_password', config.auth.resetTokenMinutes));
  }
  res.json({ ok: true, message: 'If an account exists for that email, a password reset link has been sent.' });
});

router.post('/reset-password', ipLimiter, async (req, res) => {
  const body = parse(z.object({ token: z.string(), password: passwordSchema }), req.body);
  const passwordHash = await hashPassword(body.password);
  const db = getDb();
  const userId = consumeToken(body.token, 'reset_password');
  const now = nowIso();
  db.prepare(
    `UPDATE users SET password_hash = ?, must_change_password = 0, failed_logins = 0, locked_until = NULL,
            email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?`,
  ).run(passwordHash, now, now, userId);
  destroyAllSessions(userId); // sign out everywhere
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(userId);
  res.json({ ok: true, role: user?.role, message: 'Your password has been changed. Please sign in with your new password.' });
});

export default router;
