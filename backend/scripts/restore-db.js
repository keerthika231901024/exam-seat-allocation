// Download the saved database copy from GitHub before the server starts.
// Exits with an error (so the server does NOT start with an empty database and
// overwrite the saved copy) if the download fails for any reason other than
// "no copy saved yet".
import { config } from '../src/config.js';
import { backupEnabled, backupTarget, restoreDatabase } from '../src/db/backup.js';

if (!backupEnabled) {
  console.log('[restore] BACKUP_GITHUB_REPO / BACKUP_GITHUB_TOKEN not set: data will NOT survive a restart.');
  process.exit(0);
}
try {
  const r = await restoreDatabase();
  console.log(r.restored ? `[restore] Loaded saved database (${r.bytes} bytes) from ${backupTarget} into ${config.databasePath}` : `[restore] ${r.reason}: starting with a new database.`);
} catch (e) {
  console.error(`[restore] Could not load the saved database from ${backupTarget}: ${e.message}`);
  console.error('[restore] Refusing to start, so the saved copy is not overwritten. Check BACKUP_GITHUB_REPO and BACKUP_GITHUB_TOKEN.');
  process.exit(1);
}
