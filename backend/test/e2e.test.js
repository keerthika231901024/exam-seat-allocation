// End-to-end workflow tests against a real HTTP server and a real SQLite file.
// Run with: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'essas-test-'));
const DB_FILE = path.join(tmp, 'test.db');
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_PATH: DB_FILE,
  APP_URL: 'http://localhost:5173',
  SMTP_HOST: '',
});

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { openDb, closeDb, getDb } = await import('../src/db/index.js');
const { createApp } = await import('../src/app.js');
const { outbox } = await import('../src/lib/mailer.js');

let server;
let base;

/** Minimal browser: cookie jar + CSRF header, like the real frontend. */
class Browser {
  constructor() {
    this.jar = new Map();
  }
  cookieHeader() {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  store(res) {
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i).trim();
      const v = pair.slice(i + 1).trim();
      const expired = attrs.some((a) => /expires=Thu, 01 Jan 1970/i.test(a)) || v === '';
      if (expired) this.jar.delete(k);
      else this.jar.set(k, v);
    }
  }
  async req(method, url, body, { csrf = true, redirect = 'follow' } = {}) {
    if (!this.jar.has('xsrf')) {
      const r = await fetch(`${base}/api/auth/me`, { headers: { cookie: this.cookieHeader() } });
      this.store(r);
    }
    const headers = { cookie: this.cookieHeader() };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (csrf && method !== 'GET') headers['x-csrf-token'] = this.jar.get('xsrf');
    const res = await fetch(`${base}${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect });
    this.store(res);
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not json */
    }
    return { status: res.status, body: json, headers: res.headers };
  }
  get = (u, o) => this.req('GET', u, undefined, o);
  post = (u, b = {}, o) => this.req('POST', u, b, o);
  put = (u, b = {}, o) => this.req('PUT', u, b, o);
  del = (u, o) => this.req('DELETE', u, undefined, o);
}

const lastMail = (to, type) => [...outbox].reverse().find((m) => m.to === to && m.meta?.type === type);

async function startServer() {
  openDb();
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
}
async function stopServer() {
  await new Promise((r) => server.close(r));
  closeDb();
}

before(startServer);
after(async () => {
  await stopServer();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ADMIN = { email: 'exam.admin@college.test', password: 'Admin#2026pass' };
// temp = password the admin/staff types in; password = what the person changes it to
const STAFF = { email: 'staff.one@college.test', temp: 'Welcome#2026', password: 'Staff#2026pass' };
const STU = { email: 'stu.a1@college.test', temp: 'Temp#Stu2026', password: 'Student#2026' };
const STU_B1 = { email: 'stu.b1@college.test', temp: 'Temp#B1pass9' };

const admin = new Browser();
const staff = new Browser();
const student = new Browser();

test('fresh database is empty (no demo data)', async () => {
  const db = getDb();
  for (const t of ['users', 'faculty', 'students', 'exams', 'rooms', 'allocations', 'college', 'activities']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, `${t} should be empty`);
  }
  const me = await new Browser().get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.user, null);
  assert.equal(me.body.google, undefined, 'no Google sign-in');
});

test('there is no public sign-up and no Google login', async () => {
  const b = new Browser();
  for (const url of ['/api/auth/register', '/api/auth/verify-email']) {
    const r = await b.post(url, { role: 'admin', name: 'Intruder', email: 'intruder@college.test', password: 'Intruder#123' });
    assert.equal(r.status, 404, `${url} must not exist`);
  }
  assert.equal((await b.get('/api/auth/google/start?role=student', { redirect: 'manual' })).status, 404);
  assert.equal(getDb().prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
});

test('CSRF: state-changing requests without the token are rejected', async () => {
  const b = new Browser();
  const r = await b.post('/api/auth/login', { role: 'admin', email: ADMIN.email, password: 'x' }, { csrf: false });
  assert.equal(r.status, 403);
  const r2 = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example', cookie: b.cookieHeader(), 'x-csrf-token': b.jar.get('xsrf') },
    body: '{}',
  });
  assert.equal(r2.status, 403, 'foreign Origin blocked');
});

test('administrator is created with the CLI (no hard-coded credentials)', () => {
  closeDb(); // let the CLI process write
  const out = execFileSync(process.execPath, ['scripts/create-admin.js', '--email', ADMIN.email, '--name', 'Exam Cell Admin'], {
    cwd: backendDir,
    env: { ...process.env, ADMIN_PASSWORD: ADMIN.password },
    encoding: 'utf8',
  });
  assert.match(out, /created/);
  openDb();
  const u = getDb().prepare('SELECT * FROM users WHERE email = ?').get(ADMIN.email);
  assert.equal(u.role, 'admin');
  assert.equal(u.must_change_password, 0);
  assert.match(u.password_hash, /^scrypt\$/);
  assert.ok(!u.password_hash.includes(ADMIN.password));
});

test('admin login: wrong password, wrong portal, then success', async () => {
  let r = await admin.post('/api/auth/login', { role: 'admin', email: ADMIN.email, password: 'wrong-pass1' });
  assert.equal(r.status, 401);
  assert.equal(r.body.error, 'Invalid email or password.');
  r = await admin.post('/api/auth/login', { role: 'student', email: ADMIN.email, password: ADMIN.password });
  assert.equal(r.status, 403);
  assert.match(r.body.error, /Admin login/);
  r = await admin.post('/api/auth/login', { role: 'admin', email: ADMIN.email, password: ADMIN.password });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.role, 'admin');
  assert.equal(r.body.user.mustChangePassword, false);
  const cookie = r.headers.getSetCookie().find((c) => c.startsWith('sid='));
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  const d = await admin.get('/api/data');
  assert.equal(d.status, 200);
  assert.equal(d.body.college, null);
  assert.deepEqual(d.body.students, []);
  assert.equal(d.body.allocation, null);
});

test('unauthenticated API access is refused', async () => {
  const b = new Browser();
  assert.equal((await b.get('/api/data')).status, 401);
  assert.equal((await b.get('/api/student/me')).status, 401);
  assert.equal((await b.post('/api/students', {})).status, 401);
  assert.equal((await b.post('/api/auth/change-password', { currentPassword: 'x', newPassword: 'Abcdefg1' })).status, 401);
});

let facultyId;
test('admin registers the college and creates a staff login (email + temporary password)', async () => {
  let r = await admin.put('/api/college', { name: 'Test College', code: 'TC01', address: 'Main Road', academicYear: '2026-2027', deptName: 'Exam Cell' });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.college.name, 'Test College');
  r = await admin.put('/api/college', { name: '', code: 'x', address: 'y', academicYear: 'bad', deptName: 'z' });
  assert.equal(r.status, 400);

  const fac = { name: 'Staff One', facultyId: 'fac001', department: 'CS', email: STAFF.email, assignedClass: 'BCA', assignedSection: 'a' };
  r = await admin.post('/api/faculty', { ...fac, password: 'short' });
  assert.equal(r.status, 400, 'weak temporary password rejected');
  r = await admin.post('/api/faculty', { ...fac, email: '', password: STAFF.temp });
  assert.equal(r.status, 400, 'a password needs an email');
  r = await admin.post('/api/faculty', { ...fac, password: STAFF.temp });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const f = r.body.data.faculty[0];
  facultyId = f.id;
  assert.equal(f.facultyId, 'FAC001');
  assert.equal(f.assignedSection, 'A');
  assert.equal(f.account, 'pending', 'must change password at first login');
  assert.ok(!JSON.stringify(r.body).includes(STAFF.temp), 'password never echoed back');
  const u = getDb().prepare('SELECT * FROM users WHERE email = ?').get(STAFF.email);
  assert.equal(u.role, 'faculty');
  assert.equal(u.must_change_password, 1);
  assert.match(u.password_hash, /^scrypt\$/);

  r = await admin.post('/api/faculty', { name: 'Dup', facultyId: 'FAC001', department: 'CS', email: 'other@college.test' });
  assert.equal(r.status, 409);
  r = await admin.post('/api/faculty', { name: 'Dup mail', facultyId: 'FAC009', department: 'CS', email: ADMIN.email, password: 'Another#2026' });
  assert.equal(r.status, 409, 'email already used by another login');
});

test('first login forces a password change before anything else', async () => {
  let r = await staff.post('/api/auth/login', { role: 'faculty', email: STAFF.email, password: STAFF.temp });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.mustChangePassword, true);
  assert.equal(r.body.user.facultyId, 'FAC001');

  r = await staff.get('/api/data');
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.equal((await staff.get('/api/auth/me')).body.user.mustChangePassword, true, '/auth routes still reachable');

  r = await staff.post('/api/auth/change-password', { currentPassword: 'Wrong#pass1', newPassword: STAFF.password });
  assert.equal(r.status, 400, 'wrong current password');
  r = await staff.post('/api/auth/change-password', { currentPassword: STAFF.temp, newPassword: STAFF.temp });
  assert.equal(r.status, 400, 'new password must differ');
  r = await staff.post('/api/auth/change-password', { currentPassword: STAFF.temp, newPassword: 'weak' });
  assert.equal(r.status, 400, 'password rules apply');
  r = await staff.post('/api/auth/change-password', { currentPassword: STAFF.temp, newPassword: STAFF.password });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.mustChangePassword, false);
  assert.equal((await staff.get('/api/data')).status, 200, 'same browser stays signed in');

  r = await new Browser().post('/api/auth/login', { role: 'faculty', email: STAFF.email, password: STAFF.temp });
  assert.equal(r.status, 401, 'temporary password no longer works');
  const d = (await admin.get('/api/data')).body;
  assert.equal(d.faculty[0].account, 'active');
});

test('admin can reset a staff password; old sessions end and a change is required again', async () => {
  const other = new Browser();
  let r = await other.post('/api/auth/login', { role: 'faculty', email: STAFF.email, password: STAFF.password });
  assert.equal(r.status, 200);
  const fac = { name: 'Staff One', facultyId: 'FAC001', department: 'CS', email: STAFF.email, assignedClass: 'BCA', assignedSection: 'A' };
  r = await admin.put(`/api/faculty/${facultyId}`, { ...fac, password: 'Reset#2026a' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.faculty[0].account, 'pending');
  assert.equal((await other.get('/api/data')).status, 401, 'sessions revoked after reset');
  r = await other.post('/api/auth/login', { role: 'faculty', email: STAFF.email, password: 'Reset#2026a' });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.mustChangePassword, true);

  // editing without a password keeps the login unchanged
  r = await admin.put(`/api/faculty/${facultyId}`, { ...fac, department: 'Computer Science', password: '' });
  assert.equal(r.status, 200);
  r = await staff.post('/api/auth/login', { role: 'faculty', email: STAFF.email, password: 'Reset#2026a' });
  assert.equal(r.status, 200);
  r = await staff.post('/api/auth/change-password', { currentPassword: 'Reset#2026a', newPassword: STAFF.password });
  assert.equal(r.status, 200);
});

test('staff cannot use admin functions', async () => {
  assert.equal((await staff.put('/api/college', { name: 'x' })).status, 403);
  assert.equal((await staff.post('/api/faculty', {})).status, 403);
  assert.equal((await staff.put(`/api/faculty/${facultyId}`, { password: 'Hijack#2026' })).status, 403, 'staff cannot set staff passwords');
  assert.equal((await staff.get('/api/admin/backup')).status, 403);
  assert.equal((await staff.put('/api/settings', { autoPublish: true })).status, 403);
  assert.equal((await staff.post('/api/faculty/import', { rows: [{}] })).status, 403);
});

test('admin uploads faculty from a file; rows with logins can sign in', async () => {
  const r = await admin.post('/api/faculty/import', {
    rows: [
      { name: 'Up One', facultyId: 'up001', department: 'CS', email: 'up1@college.test', assignedClass: 'BCA', assignedSection: 'a', password: 'Upload#2026' },
      { name: 'Up Two', facultyId: 'UP002', department: 'CS', email: 'up2@college.test' },
      { name: 'Dup ID', facultyId: 'UP001', department: 'CS', email: 'up3@college.test' },
      { name: 'Dup Mail', facultyId: 'UP004', department: 'CS', email: STAFF.email },
      { name: 'Bad Pw', facultyId: 'UP005', department: 'CS', email: 'up5@college.test', password: 'short' },
      { name: 'No Mail', facultyId: 'UP006', department: 'CS', email: '' },
    ],
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.added, 2);
  assert.deepEqual(r.body.skipped.map((s) => s.facultyId), ['UP001', 'UP004', 'UP005', 'UP006']);
  const one = r.body.data.faculty.find((f) => f.facultyId === 'UP001');
  assert.equal(one.assignedSection, 'A');
  const b = new Browser();
  const login = await b.post('/api/auth/login', { role: 'faculty', email: 'up1@college.test', password: 'Upload#2026' });
  assert.equal(login.status, 200);
  for (const f of r.body.data.faculty.filter((x) => /^UP00[12]$/.test(x.facultyId))) await admin.del(`/api/faculty/${f.id}`);
});

let ids = {};
test('staff manages students, exams and rooms', async () => {
  const add = (s) => staff.post('/api/students', { department: 'Computer Applications', className: 'BCA', year: '3', semester: '5', ...s });
  let r = await add({ name: 'Student A1', regNo: 'reg-a1', section: 'a', email: STU.email, password: STU.temp });
  assert.equal(r.body.data.students[0].account, 'pending');
  assert.equal(r.status, 201);
  r = await add({ name: 'Dup', regNo: 'REG-A1', section: 'A' });
  assert.equal(r.status, 409, 'duplicate register number');
  r = await add({ name: 'Bad', regNo: "' OR 1=1 --", section: 'A' });
  assert.equal(r.status, 400, 'injection-shaped input rejected by validation');
  r = await add({ name: '<img src=x onerror=alert(1)>', regNo: 'REG-X1', section: 'A' });
  assert.equal(r.status, 201, 'stored as text; React escapes on output');
  await staff.del(`/api/students/${r.body.data.students.find((s) => s.regNo === 'REG-X1').id}`);

  r = await staff.post('/api/students/import', {
    rows: [
      { name: 'Student A2', regNo: 'REG-A2', department: 'CA', className: 'BCA', year: '3', semester: '5', section: 'A' },
      { name: 'Student A3', regNo: 'REG-A3', department: 'CA', className: 'BCA', year: '3', semester: '5', section: 'A' },
      { name: 'Student B1', regNo: 'REG-B1', department: 'CA', className: 'BCA', year: '3', semester: '5', section: 'B', email: STU_B1.email, password: STU_B1.temp },
      { name: 'Student B2', regNo: 'REG-B2', department: 'CA', className: 'BCA', year: '3', semester: '5', section: 'B' },
      { name: 'Student B3', regNo: 'REG-B3', department: 'CA', className: 'BCA', year: '3', semester: '5', section: 'B' },
      { name: 'Dup', regNo: 'REG-A2', department: 'CA', className: 'BCA', year: '3', semester: '5', section: 'A' },
      { name: 'No Mail', regNo: 'REG-Z8', department: 'CA', className: 'BCA', year: '3', semester: '5', section: 'A', password: 'Temp#Z8pass1' },
      { name: '', regNo: 'REG-Z9', department: 'CA', className: 'BCA', year: '3', semester: '5', section: 'A' },
    ],
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.added, 5);
  assert.equal(r.body.skipped.length, 3);
  assert.match(r.body.skipped.map((s) => s.reason).join(), /Email is required/);
  assert.equal(r.body.data.students.find((s) => s.regNo === 'REG-B1').account, 'pending', 'import created the login');
  assert.equal(r.body.data.students.find((s) => s.regNo === 'REG-B2').account, 'none');
  assert.equal(r.body.data.students.length, 6);

  r = await staff.post('/api/exams', {
    name: 'BCA Semester Exam',
    subjectName: 'Software Engineering',
    subjectCode: 'bca501',
    date: '2026-12-23',
    session: 'Morning',
    startTime: '10:00',
    endTime: '09:00',
    classes: [{ className: 'BCA', section: 'A', count: 3 }],
  });
  assert.equal(r.status, 400, 'end before start rejected');
  r = await staff.post('/api/exams', {
    name: 'BCA Semester Exam',
    subjectName: 'Software Engineering',
    subjectCode: 'bca501',
    date: '2026-12-23',
    session: 'Morning',
    startTime: '10:00',
    endTime: '13:00',
    classes: [
      { id: 'ec_clientA1', className: 'BCA', department: 'CA', year: '3', section: 'A', count: 3 },
      { id: 'ec_clientB1', className: 'BCA', department: 'CA', year: '3', section: 'B', count: 3 },
    ],
  });
  assert.equal(r.status, 201);
  ids.exam = r.body.id;
  assert.equal(r.body.data.activeExamId, ids.exam);
  assert.equal(r.body.data.exams[0].subjectCode, 'BCA501');

  r = await staff.put('/api/rooms', { rooms: [{ id: 'room_client001', roomNo: '101', rows: 2, cols: 2, benches: 2, perBench: 2, maxCapacity: '' }] });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.rooms[0].id, 'room_client001');
  r = await staff.put('/api/rooms', { rooms: [{ roomNo: '101', rows: 2, cols: 2, benches: 9, perBench: 2 }] });
  assert.equal(r.status, 400, 'benches > rows×cols rejected');
  r = await staff.put('/api/rooms', { rooms: [{ roomNo: '101', rows: 1, cols: 1, benches: 1, perBench: 1 }, { roomNo: '101', rows: 1, cols: 1, benches: 1, perBench: 1 }] });
  assert.equal(r.status, 400, 'duplicate room numbers rejected');
});

test('allocation respects capacity, then regenerates, edits and publishes', async () => {
  // 4 seats for 6 students -> 2 unallocated
  let r = await staff.post('/api/allocation/generate', { examId: ids.exam, groups: ['BCA||A', 'BCA||B'], roomIds: ['room_client001'] });
  assert.equal(r.status, 200);
  assert.equal(r.body.allocated, 4);
  assert.equal(r.body.unallocated, 2);
  assert.equal(r.body.data.allocation.unallocated.length, 2);
  assert.equal(r.body.data.allocation.published, false);

  r = await staff.put('/api/rooms', {
    rooms: [
      { id: 'room_client001', roomNo: '101', rows: 2, cols: 2, benches: 2, perBench: 2, maxCapacity: '' },
      { id: 'room_client002', roomNo: '102', rows: 2, cols: 2, benches: 4, perBench: 1, maxCapacity: 3 },
    ],
  });
  assert.equal(r.status, 200);
  r = await staff.post('/api/allocation/generate', { examId: ids.exam, groups: ['BCA||A', 'BCA||B', 'BSC||A'], roomIds: ['room_client001', 'room_client002'] });
  assert.equal(r.status, 400, 'group not in the exam rejected');
  r = await staff.post('/api/allocation/generate', { examId: ids.exam, groups: ['BCA||A', 'BCA||B'], roomIds: ['room_client001', 'room_client002'] });
  assert.equal(r.status, 200);
  assert.equal(r.body.allocated, 6);
  const alloc = r.body.data.allocation;
  assert.equal(alloc.rooms[1].capacity, 3, 'max capacity respected');
  const seated = alloc.rooms.flatMap((rm) => rm.seats.filter((s) => s.studentId).map((s) => s.studentId));
  assert.equal(new Set(seated).size, seated.length, 'no student seated twice');

  // swap first two seats of room 101
  const [s1, s2] = alloc.rooms[0].seats;
  r = await staff.put('/api/allocation/seats', {
    action: 'Seats Swapped',
    changes: [
      { roomId: 'room_client001', seatNo: s1.seatNo, studentId: s2.studentId },
      { roomId: 'room_client001', seatNo: s2.seatNo, studentId: s1.studentId },
    ],
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.allocation.rooms[0].seats[0].studentId, s2.studentId);
  // seating the same student twice is refused
  r = await staff.put('/api/allocation/seats', { changes: [{ roomId: 'room_client001', seatNo: s1.seatNo, studentId: s1.studentId }] });
  assert.equal(r.status, 409);
  // a seat that does not exist is refused
  r = await staff.put('/api/allocation/seats', { changes: [{ roomId: 'room_client002', seatNo: 4, studentId: null }] });
  assert.equal(r.status, 400);
});


test('student: logs in with the credentials staff gave, changes password, sees only own seat', async () => {
  let r = await student.post('/api/auth/login', { role: 'faculty', email: STU.email, password: STU.temp });
  assert.equal(r.status, 403, 'student cannot use the staff portal');
  r = await student.post('/api/auth/login', { role: 'student', email: STU.email, password: STU.temp });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.regNo, 'REG-A1');
  assert.equal(r.body.user.mustChangePassword, true);
  r = await student.get('/api/student/me');
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'PASSWORD_CHANGE_REQUIRED');
  r = await student.post('/api/auth/change-password', { currentPassword: STU.temp, newPassword: STU.password });
  assert.equal(r.status, 200);

  r = await student.get('/api/student/me');
  assert.equal(r.status, 200);
  assert.equal(r.body.student.regNo, 'REG-A1');
  assert.equal(r.body.published, false);
  assert.equal(r.body.seat, null, 'nothing visible before publishing');

  assert.equal((await student.get('/api/data')).status, 403, 'students cannot read all data');
  assert.equal((await student.post('/api/allocation/publish', { published: true })).status, 403);
  assert.equal((await student.put('/api/students/x', {})).status, 403);

  r = await staff.post('/api/allocation/publish', { published: true });
  assert.equal(r.status, 200);
  r = await student.get('/api/student/me');
  assert.equal(r.body.published, true);
  assert.ok(r.body.seat, 'seat visible after publishing');
  assert.equal(r.body.seat.exam.subjectCode, 'BCA501');
  const json = JSON.stringify(r.body);
  for (const other of ['REG-A2', 'REG-A3', 'REG-B1', 'Student B2']) assert.ok(!json.includes(other), `must not leak ${other}`);
  const marks = r.body.seat.room.seats.map((s) => s.studentId).filter(Boolean);
  assert.ok(marks.every((m) => m === 'me' || m === 'x'));
  assert.equal(marks.filter((m) => m === 'me').length, 1);

  // the imported student can log in too
  const b1 = new Browser();
  r = await b1.post('/api/auth/login', { role: 'student', email: STU_B1.email, password: STU_B1.temp });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.regNo, 'REG-B1');
});

test('staff can reset a student password', async () => {
  const d = (await staff.get('/api/data')).body;
  const b1 = d.students.find((s) => s.regNo === 'REG-B1');
  const { id, account, ...rest } = b1;
  const r = await staff.put(`/api/students/${id}`, { ...rest, password: 'NewTemp#B1x2' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await new Browser().post('/api/auth/login', { role: 'student', email: STU_B1.email, password: STU_B1.temp })).status, 401);
  assert.equal((await new Browser().post('/api/auth/login', { role: 'student', email: STU_B1.email, password: 'NewTemp#B1x2' })).status, 200);
});

test('data persists across a server restart', async () => {
  await stopServer();
  await startServer();
  const r = await staff.get('/api/data');
  assert.equal(r.status, 200, 'session survives restart (stored in DB)');
  assert.equal(r.body.students.length, 6);
  assert.equal(r.body.allocation.published, true);
  assert.equal(r.body.college.name, 'Test College');
});

test('forgot / reset password signs out all sessions', async () => {
  const other = new Browser();
  let r = await other.post('/api/auth/forgot-password', { email: 'nobody@college.test' });
  assert.equal(r.status, 200, 'same answer for unknown accounts');
  r = await other.post('/api/auth/forgot-password', { email: STU.email });
  assert.equal(r.status, 200);
  const token = lastMail(STU.email, 'reset').meta.token;
  r = await other.post('/api/auth/reset-password', { token, password: 'weak' });
  assert.equal(r.status, 400);
  r = await other.post('/api/auth/reset-password', { token, password: 'NewStudent#2027' });
  assert.equal(r.status, 200);
  assert.equal((await student.get('/api/student/me')).status, 401, 'old session revoked');
  r = await other.post('/api/auth/reset-password', { token, password: 'Another#2028' });
  assert.equal(r.status, 400, 'reset token single-use');
  r = await student.post('/api/auth/login', { role: 'student', email: STU.email, password: 'NewStudent#2027' });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.mustChangePassword, false);
});


test('account locks after repeated failed logins', async () => {
  const b = new Browser();
  let r;
  for (let i = 0; i < 5; i += 1) r = await b.post('/api/auth/login', { role: 'faculty', email: STAFF.email, password: 'Wrong#pass1' });
  assert.equal(r.status, 429);
  r = await b.post('/api/auth/login', { role: 'faculty', email: STAFF.email, password: STAFF.password });
  assert.equal(r.status, 429, 'even the right password is refused while locked');
  getDb().prepare('UPDATE users SET locked_until = NULL WHERE email = ?').run(STAFF.email);
});

test('deleting a student releases the seat and removes the login', async () => {
  const d = (await staff.get('/api/data')).body;
  const a1 = d.students.find((s) => s.regNo === 'REG-A1');
  assert.equal(a1.account, 'active');
  const r = await staff.del(`/api/students/${a1.id}`);
  assert.equal(r.status, 200);
  const seated = r.body.data.allocation.rooms.flatMap((rm) => rm.seats.map((s) => s.studentId));
  assert.ok(!seated.includes(a1.id));
  assert.equal((await student.get('/api/student/me')).status, 401);
  assert.equal(getDb().prepare('SELECT COUNT(*) AS n FROM users WHERE email = ?').get(STU.email).n, 0);
});

test('backup, restore and clear (admin only)', async () => {
  let r = await admin.get('/api/admin/backup');
  assert.equal(r.status, 200);
  const backup = r.body;
  assert.equal(backup.students.length, 5);
  assert.ok(!JSON.stringify(backup).includes('scrypt$'), 'no password hashes in backups');
  r = await admin.post('/api/admin/clear', { confirm: true });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.students.length, 0);
  assert.equal(r.body.data.allocation, null);
  assert.equal(getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'faculty'").get().n, 0, 'staff logins removed with their records');
  r = await admin.post('/api/admin/restore', backup);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.students.length, 5);
  assert.equal(r.body.data.rooms.length, 2);
  assert.equal(r.body.data.allocation.published, true);
  r = await admin.post('/api/admin/restore', { format: 'nope' });
  assert.equal(r.status, 400);
});

test('logout ends the session', async () => {
  let r = await admin.post('/api/auth/logout');
  assert.equal(r.status, 200);
  r = await admin.get('/api/auth/me');
  assert.equal(r.body.user, null);
  assert.equal((await admin.get('/api/data')).status, 401);
});
