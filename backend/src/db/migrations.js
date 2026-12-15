import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Apply every *.sql file in `dir` that has not been applied yet, in file-name
 * order, each inside its own transaction. Applied files are recorded in
 * schema_migrations together with a checksum so accidental edits are noticed.
 */
export function runMigrations(db, dir) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    checksum TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`);
  const applied = new Map(db.prepare('SELECT name, checksum FROM schema_migrations').all().map((r) => [r.name, r.checksum]));
  const files = fs.readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  const done = [];
  for (const file of files) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const checksum = simpleHash(sql.replace(/\r\n/g, '\n'));
    if (applied.has(file)) {
      if (applied.get(file) !== checksum) console.warn(`[db] warning: migration ${file} changed after it was applied.`);
      continue;
    }
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (name, checksum, applied_at) VALUES (?, ?, ?)').run(file, checksum, new Date().toISOString());
    })();
    done.push(file);
  }
  return done;
}

function simpleHash(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}
