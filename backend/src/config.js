import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(here, '..');
export const PROJECT_ROOT = path.resolve(BACKEND_ROOT, '..');

dotenv.config({ path: path.join(BACKEND_ROOT, '.env'), quiet: true });

const env = process.env;
const bool = (v, d = false) => (v == null || v === '' ? d : /^(1|true|yes|on)$/i.test(v));
const int = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};

const NODE_ENV = env.NODE_ENV || 'development';
const isProd = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';
const PORT = int(env.PORT, 4000);
const APP_URL = (env.APP_URL || (isProd ? '' : 'http://localhost:5173')).replace(/\/+$/, '');

export const config = {
  env: NODE_ENV,
  isProd,
  isTest,
  port: PORT,
  /** Public URL users open in the browser (used in emails and OAuth redirects). */
  appUrl: APP_URL,
  appOrigin: APP_URL ? new URL(APP_URL).origin : '',
  trustProxy: env.TRUST_PROXY ? (/^\d+$/.test(env.TRUST_PROXY) ? int(env.TRUST_PROXY, 1) : env.TRUST_PROXY) : false,
  databasePath: path.resolve(BACKEND_ROOT, env.DATABASE_PATH || '../database/data/seat_allocation.db'),
  migrationsDir: path.join(PROJECT_ROOT, 'database', 'migrations'),
  frontendDist: path.join(PROJECT_ROOT, 'frontend', 'dist'),
  serveFrontend: bool(env.SERVE_FRONTEND, isProd),

  session: {
    ttlHours: int(env.SESSION_TTL_HOURS, 12),
    idleMinutes: int(env.SESSION_IDLE_MINUTES, 120),
    secureCookies: bool(env.COOKIE_SECURE, isProd),
  },

  auth: {
    maxFailedLogins: int(env.MAX_FAILED_LOGINS, 5),
    lockMinutes: int(env.LOCK_MINUTES, 15),
    verifyTokenHours: 24,
    resetTokenMinutes: 60,
  },

  mail: {
    host: env.SMTP_HOST || '',
    port: int(env.SMTP_PORT, 587),
    secure: bool(env.SMTP_SECURE, int(env.SMTP_PORT, 587) === 465),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || env.SMTP_USER || '',
  },
};

// A placeholder or missing password means email is not set up yet (links are then shown on screen in development).
config.mail.enabled = Boolean(config.mail.host && config.mail.from && (!config.mail.user || (config.mail.pass && !/^PASTE_/.test(config.mail.pass))));

/** Refuse to start in production with an unsafe or incomplete configuration. */
export function assertProductionConfig() {
  if (!isProd) return;
  const problems = [];
  if (!APP_URL) problems.push('APP_URL is required.');
  else if (!APP_URL.startsWith('https://')) problems.push('APP_URL must use https:// in production.');
  if (!config.session.secureCookies) problems.push('COOKIE_SECURE must not be disabled in production.');
  if (problems.length) {
    throw new Error(`Invalid production configuration:\n - ${problems.join('\n - ')}`);
  }
}
