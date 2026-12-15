// CLI: `npm run migrate` – create the database file and apply pending migrations.
import { config } from '../config.js';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { runMigrations } from './migrations.js';

fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
const db = new Database(config.databasePath);
db.pragma('foreign_keys = ON');
const done = runMigrations(db, config.migrationsDir);
console.log(done.length ? `Applied: ${done.join(', ')}` : 'Database is up to date.');
console.log(`Database: ${config.databasePath}`);
db.close();
