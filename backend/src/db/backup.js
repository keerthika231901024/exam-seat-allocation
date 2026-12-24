// Keeps the SQLite database safe on hosts whose disk is wiped on restart (e.g. Render free plan).
// A copy of the whole database is stored in a PRIVATE GitHub repository:
//   - restoreDatabase()  downloads it before the server opens the database;
//   - scheduleBackup()   uploads a fresh copy a few seconds after data changes;
//   - flushBackup()      uploads immediately (used on shutdown).
// Enabled only when BACKUP_GITHUB_REPO and BACKUP_GITHUB_TOKEN are set.
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { getDb } from './index.js';

const env = process.env;
const repo = (env.BACKUP_GITHUB_REPO || '').trim(); // "owner/name"
const token = (env.BACKUP_GITHUB_TOKEN || '').trim();
const branch = (env.BACKUP_GITHUB_BRANCH || 'main').trim();
const filePath = (env.BACKUP_GITHUB_PATH || 'seat_allocation.db').trim().replace(/^\/+/, '');
const delayMs = Math.max(1000, parseInt(env.BACKUP_DELAY_MS, 10) || 5000);

export const backupEnabled = Boolean(repo && token);

const apiBase = (env.BACKUP_GITHUB_API || 'https://api.github.com').replace(/\/+$/, '');
const url = `${apiBase}/repos/${repo}/contents/${filePath.split('/').map(encodeURIComponent).join('/')}`;
const headers = (accept = 'application/vnd.github+json') => ({
  Authorization: `Bearer ${token}`,
  Accept: accept,
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'exam-seat-allocation-backup',
});

let sha = null; // blob sha of the stored copy (needed to replace it)
let lastSavedChanges = -1;
let timer = null;
let running = null;
let pending = false;

async function fetchSha() {
  const res = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, { headers: headers() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).sha;
}

/** Download the stored database to config.databasePath. Throws on any error except "no copy yet". */
export async function restoreDatabase() {
  if (!backupEnabled) return { restored: false, reason: 'backup not configured' };
  sha = await fetchSha();
  if (!sha) return { restored: false, reason: 'no saved copy yet (first start)' };
  const res = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, { headers: headers('application/vnd.github.raw+json') });
  if (!res.ok) throw new Error(`Download failed: GitHub answered ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.subarray(0, 16).toString('latin1') !== 'SQLite format 3\0') throw new Error('The saved copy is not an SQLite database.');
  fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
  for (const f of [`${config.databasePath}-wal`, `${config.databasePath}-shm`]) fs.rmSync(f, { force: true });
  fs.writeFileSync(config.databasePath, buf);
  return { restored: true, bytes: buf.length };
}

async function upload(force) {
  const db = getDb();
  const changes = db.prepare('SELECT total_changes() AS n').get().n;
  if (!force && changes === lastSavedChanges) return;
  const content = db.serialize().toString('base64');
  for (let attempt = 0; attempt < 2; attempt++) {
    if (sha === null && attempt === 0) sha = await fetchSha();
    const body = { message: `Database backup ${new Date().toISOString()}`, content, branch, ...(sha ? { sha } : {}) };
    const res = await fetch(url, { method: 'PUT', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.ok) {
      sha = (await res.json()).content.sha;
      lastSavedChanges = changes;
      return;
    }
    if (res.status === 409 || res.status === 422) {
      sha = await fetchSha(); // stored copy changed underneath us: refresh and retry once
      continue;
    }
    throw new Error(`Upload failed: GitHub answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  throw new Error('Upload failed after retry.');
}

/** Upload now (waits for any upload already running). */
export async function flushBackup({ force = false } = {}) {
  if (!backupEnabled) return;
  clearTimeout(timer);
  timer = null;
  if (running) {
    pending = true;
    await running;
  }
  pending = false;
  running = upload(force)
    .catch((e) => console.error(`[backup] ${e.message}`))
    .finally(() => {
      running = null;
    });
  await running;
  if (pending) await flushBackup();
}

/** Upload a few seconds from now (many changes in a row become one upload). */
export function scheduleBackup() {
  if (!backupEnabled || timer) return;
  timer = setTimeout(() => {
    timer = null;
    flushBackup();
  }, delayMs);
  timer.unref?.();
}

/** Express middleware: after every request that changes data, schedule a backup. */
export function backupAfterWrites(req, res, next) {
  if (backupEnabled && req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    res.on('finish', scheduleBackup);
  }
  next();
}

export const backupTarget = backupEnabled ? `github.com/${repo} (${branch}:${filePath})` : '';
