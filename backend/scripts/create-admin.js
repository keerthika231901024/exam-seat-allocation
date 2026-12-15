// Create (or reset the password of) an administrator account.
//   npm run create-admin -- --email you@college.edu --name "Exam Cell Admin"
// The password is typed interactively and never stored in plain text.
// For non-interactive deployment set ADMIN_PASSWORD in the environment once.
import readline from 'node:readline';
import { config } from '../src/config.js';
import { closeDb, openDb } from '../src/db/index.js';
import { hashPassword, newId, nowIso } from '../src/lib/security.js';
import { email as emailSchema, password as passwordSchema } from '../src/lib/validate.js';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.includes(question)) rl.output.write(s);
        else if (s !== '\r\n' && s !== '\n') rl.output.write('*');
        else rl.output.write(s);
      };
    }
    rl.question(question, (a) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(a);
    });
  });
}

const fail = (msg) => {
  console.error(`Error: ${msg}`);
  process.exit(1);
};

const interactive = Boolean(process.stdin.isTTY);
const emailIn = arg('email') || (interactive ? await ask('Administrator email: ') : fail('Pass --email when not running in a terminal.'));
const parsedEmail = emailSchema.safeParse(emailIn);
if (!parsedEmail.success) fail(parsedEmail.error.issues[0].message);
const email = parsedEmail.data;
const name = (arg('name') || (interactive ? await ask('Display name [Administrator]: ') : '') || 'Administrator').trim().slice(0, 100);

let password = process.env.ADMIN_PASSWORD;
if (!password) {
  if (!interactive) fail('Set ADMIN_PASSWORD when not running in a terminal.');
  password = await ask('Password (min 8 chars, letters + numbers): ', { hidden: true });
  const again = await ask('Repeat password: ', { hidden: true });
  if (password !== again) fail('Passwords do not match.');
}
const parsedPw = passwordSchema.safeParse(password);
if (!parsedPw.success) fail(parsedPw.error.issues[0].message);

const db = openDb();
const hash = await hashPassword(password);
const now = nowIso();
const existing = db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email);
if (existing && existing.role !== 'admin') fail(`${email} already belongs to a ${existing.role} account.`);
if (existing) {
  db.prepare('UPDATE users SET password_hash = ?, name = ?, email_verified_at = COALESCE(email_verified_at, ?), is_active = 1, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?').run(hash, name, now, now, existing.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existing.id);
  console.log(`Administrator ${email} updated (password reset, all sessions signed out).`);
} else {
  db.prepare('INSERT INTO users (id, email, name, role, password_hash, email_verified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(newId('usr'), email, name, 'admin', hash, now, now, now);
  console.log(`Administrator ${email} created.`);
}
console.log(`Database: ${config.databasePath}`);
closeDb();
