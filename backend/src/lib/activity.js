import { getDb } from '../db/index.js';

/** Append an entry to the activity log shown on the dashboards. */
export function logActivity(actor, activity, details = '') {
  const db = getDb();
  db.prepare('INSERT INTO activities (ts, activity, details, actor) VALUES (?, ?, ?, ?)').run(
    new Date().toISOString(),
    activity,
    String(details).slice(0, 500),
    actor?.name || 'System',
  );
  // keep the log bounded
  db.prepare('DELETE FROM activities WHERE id <= (SELECT id FROM activities ORDER BY id DESC LIMIT 1 OFFSET 1000)').run();
}
