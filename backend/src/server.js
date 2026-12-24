import { assertProductionConfig, config } from './config.js';
import { closeDb, openDb } from './db/index.js';
import { createApp } from './app.js';
import { verifyMailTransport } from './lib/mailer.js';
import { backupEnabled, backupTarget, flushBackup } from './db/backup.js';

assertProductionConfig();
const db = openDb();
const app = createApp();

const server = app.listen(config.port, () => {
  const admins = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get().n;
  console.log(`[server] API listening on http://localhost:${config.port} (${config.env})`);
  console.log(`[server] Database: ${config.databasePath}`);
  console.log(`[server] Public URL: ${config.appUrl}`);
  console.log(`[server] Email: ${config.mail.enabled ? `SMTP ${config.mail.host} (password reset emails on)` : 'not configured â€“ "Forgot password" asks users to contact the administrator'}`);
  console.log(`[server] Backup: ${backupEnabled ? `saved to ${backupTarget} after every change` : 'OFF – data is lost when the host wipes its disk'}`);
  if (!admins) console.log('[server] No administrator account yet. Create one with:  npm run create-admin');
});

if (config.mail.enabled) {
  verifyMailTransport().catch((e) => console.error(`[mail] SMTP connection failed: ${e.message}`));
}

// Save once at start (picks up changes made by create-admin) and on every shutdown.
if (backupEnabled) flushBackup({ force: true });

let stopping = false;
const shutdown = () => {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 20000).unref();
  server.close(async () => {
    await flushBackup();
    closeDb();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
