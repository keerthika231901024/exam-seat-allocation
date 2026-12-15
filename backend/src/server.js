import { assertProductionConfig, config } from './config.js';
import { closeDb, openDb } from './db/index.js';
import { createApp } from './app.js';
import { verifyMailTransport } from './lib/mailer.js';

assertProductionConfig();
const db = openDb();
const app = createApp();

const server = app.listen(config.port, () => {
  const admins = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get().n;
  console.log(`[server] API listening on http://localhost:${config.port} (${config.env})`);
  console.log(`[server] Database: ${config.databasePath}`);
  console.log(`[server] Public URL: ${config.appUrl}`);
  console.log(`[server] Email: ${config.mail.enabled ? `SMTP ${config.mail.host} (password reset emails on)` : 'not configured – "Forgot password" asks users to contact the administrator'}`);
  if (!admins) console.log('[server] No administrator account yet. Create one with:  npm run create-admin');
});

if (config.mail.enabled) {
  verifyMailTransport().catch((e) => console.error(`[mail] SMTP connection failed: ${e.message}`));
}

const shutdown = () => {
  server.close(() => {
    closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
