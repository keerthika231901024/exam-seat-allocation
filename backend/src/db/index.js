import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from '../config.js';
import { runMigrations } from './migrations.js';

let db = null;

/** Open (and migrate) the SQLite database. Safe to call repeatedly. */
export function openDb(file = config.databasePath) {
  if (db) return db;
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new Database(file);
  db.pragma('journal_mode = WAL'); // durable, concurrent readers
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  runMigrations(db, config.migrationsDir);
  return db;
}

export function getDb() {
  if (!db) throw new Error('Database not opened. Call openDb() first.');
  return db;
}

export function closeDb() {
  if (db) db.close();
  db = null;
}

/** Run fn inside a transaction (all-or-nothing). */
export const tx = (fn) => getDb().transaction(fn)();
