// College, faculty, student, examination, room and settings records (staff only).
import { Router } from 'express';
import { z } from 'zod';
import { getDb, tx } from '../db/index.js';
import { conflict, notFound } from '../lib/errors.js';
import { logActivity } from '../lib/activity.js';
import { hashPassword, newId, nowIso } from '../lib/security.js';
import { collegeSchema, examSchema, facultySchema, parse, password as passwordSchema, roomsSchema, studentSchema } from '../lib/validate.js';
import { requireRole } from '../middleware/auth.js';
import { syncRecordLogin } from '../services/accounts.js';
import { roomCapacity } from '../services/allocation.js';
import { staffSnapshot } from '../services/data.js';

const router = Router();
const staff = requireRole('admin', 'faculty');
const admin = requireRole('admin');
const db = () => getDb();

/** Every mutation answers with the fresh dataset so the UI never shows stale values. */
const reply = (req, res, extra = {}, status = 200) => res.status(status).json({ ok: true, ...extra, data: staffSnapshot(req.user) });

router.get('/data', staff, (req, res) => res.json(staffSnapshot(req.user)));

// ---------------------------------------------------------------- college --
router.put('/college', admin, (req, res) => {
  const c = parse(collegeSchema, req.body);
  db()
    .prepare(
      `INSERT INTO college (id, name, code, address, academic_year, dept_name, dept_head, dept_email, dept_phone, updated_at)
       VALUES (1, @name, @code, @address, @academicYear, @deptName, @deptHead, @deptEmail, @deptPhone, @now)
       ON CONFLICT(id) DO UPDATE SET name=@name, code=@code, address=@address, academic_year=@academicYear,
         dept_name=@deptName, dept_head=@deptHead, dept_email=@deptEmail, dept_phone=@deptPhone, updated_at=@now`,
    )
    .run({ ...c, deptEmail: c.deptEmail || '', now: nowIso() });
  logActivity(req.user, 'College Registered', c.name);
  reply(req, res);
});

// ------------------------------------------------------- shared helpers --

/** An email may belong to only one staff member, student or admin. */
function assertEmailFree(email, { facultyId = null, studentId = null } = {}) {
  if (!email) return;
  const f = db().prepare('SELECT id, name FROM faculty WHERE email = ? COLLATE NOCASE').get(email);
  if (f && f.id !== facultyId) throw conflict(`This email is already used by staff member ${f.name}.`, { fields: { email: 'Email already in use.' } });
  const s = db().prepare('SELECT id, name, reg_no FROM students WHERE email = ? COLLATE NOCASE').get(email);
  if (s && s.id !== studentId) throw conflict(`This email is already used by student ${s.name} (${s.reg_no}).`, { fields: { email: 'Email already in use.' } });
  const u = db().prepare('SELECT faculty_id, student_id, role FROM users WHERE email = ? COLLATE NOCASE').get(email);
  if (u && !(facultyId && u.faculty_id === facultyId) && !(studentId && u.student_id === studentId)) {
    throw conflict('This email already belongs to another user account.', { fields: { email: 'Email already in use.' } });
  }
}

/** Optional login password typed by the admin/staff ('' or missing = leave unchanged). */
async function loginPasswordHash(body) {
  const { password } = parse(z.object({ password: z.union([z.literal(''), z.null(), passwordSchema]).optional() }), { password: body?.password });
  return password ? hashPassword(password) : null;
}

// ---------------------------------------------------------------- faculty --
router.post('/faculty', admin, async (req, res) => {
  const f = parse(facultySchema, req.body);
  const passwordHash = await loginPasswordHash(req.body);
  tx(() => {
    if (db().prepare('SELECT 1 FROM faculty WHERE faculty_code = ?').get(f.facultyId)) throw conflict(`Faculty ID ${f.facultyId} already exists.`, { fields: { facultyId: 'Already exists.' } });
    assertEmailFree(f.email);
    const now = nowIso();
    db()
      .prepare(
        `INSERT INTO faculty (id, name, faculty_code, department, email, assigned_class, assigned_section, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run((f.id = newId('fac')), f.name, f.facultyId, f.department, f.email, f.assignedClass, f.assignedSection, now, now);
    syncRecordLogin({ role: 'faculty', recordId: f.id, email: f.email, name: f.name, passwordHash });
  });
  logActivity(req.user, 'Faculty Added', `ID: ${f.facultyId}, Name: ${f.name}${passwordHash ? ' (login created)' : ''}`);
  reply(req, res, {}, 201);
});

router.post('/faculty/import', admin, async (req, res) => {
  const { rows } = parse(z.object({ rows: z.array(z.record(z.string(), z.unknown())).min(1, 'The file contains no rows.').max(2000, 'At most 2,000 rows can be imported at once.') }), req.body);
  const skipped = [];
  let added = 0;
  // Optional "Password" column: hash in parallel before the transaction.
  const hashes = await Promise.all(
    rows.map(async (raw) => {
      const pw = raw.password == null ? '' : String(raw.password);
      if (!pw) return { hash: null };
      const ok = passwordSchema.safeParse(pw);
      return ok.success ? { hash: await hashPassword(pw) } : { error: ok.error.issues[0].message };
    }),
  );
  tx(() => {
    const seenId = new Set();
    const seenEmail = new Set();
    const now = nowIso();
    const ins = db().prepare(
      `INSERT INTO faculty (id, name, faculty_code, department, email, assigned_class, assigned_section, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    rows.forEach((raw, i) => {
      const r = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v == null ? '' : String(v)]));
      const label = { facultyId: r.facultyId || '', name: r.name || '' };
      const ok = facultySchema.safeParse(r);
      if (!ok.success) return skipped.push({ ...label, reason: ok.error.issues[0].message });
      const f = ok.data;
      if (hashes[i].error) return skipped.push({ ...label, reason: `Password: ${hashes[i].error}` });
      if (seenId.has(f.facultyId) || db().prepare('SELECT 1 FROM faculty WHERE faculty_code = ?').get(f.facultyId)) return skipped.push({ ...label, reason: 'Duplicate faculty ID' });
      if (seenEmail.has(f.email)) return skipped.push({ ...label, reason: 'Duplicate email address' });
      try {
        assertEmailFree(f.email);
      } catch {
        return skipped.push({ ...label, reason: 'Email already in use' });
      }
      seenId.add(f.facultyId);
      seenEmail.add(f.email);
      const id = newId('fac');
      ins.run(id, f.name, f.facultyId, f.department, f.email, f.assignedClass, f.assignedSection, now, now);
      syncRecordLogin({ role: 'faculty', recordId: id, email: f.email, name: f.name, passwordHash: hashes[i].hash });
      added += 1;
    });
  });
  if (added) logActivity(req.user, 'Faculty Imported', `${added} faculty records uploaded`);
  reply(req, res, { added, skipped: skipped.slice(0, 500) });
});

router.put('/faculty/:id', admin, async (req, res) => {
  const f = parse(facultySchema, req.body);
  const passwordHash = await loginPasswordHash(req.body);
  const id = req.params.id;
  tx(() => {
    if (!db().prepare('SELECT 1 FROM faculty WHERE id = ?').get(id)) throw notFound('Faculty member not found.');
    const dup = db().prepare('SELECT id FROM faculty WHERE faculty_code = ?').get(f.facultyId);
    if (dup && dup.id !== id) throw conflict(`Faculty ID ${f.facultyId} already exists.`, { fields: { facultyId: 'Already exists.' } });
    assertEmailFree(f.email, { facultyId: id });
    db()
      .prepare(
        `UPDATE faculty SET name=?, faculty_code=?, department=?, email=?, assigned_class=?, assigned_section=?, updated_at=? WHERE id=?`,
      )
      .run(f.name, f.facultyId, f.department, f.email, f.assignedClass, f.assignedSection, nowIso(), id);
    syncRecordLogin({ role: 'faculty', recordId: id, email: f.email, name: f.name, passwordHash });
  });
  logActivity(req.user, 'Faculty Updated', `ID: ${f.facultyId}, Name: ${f.name}${passwordHash ? ' (password reset)' : ''}`);
  reply(req, res);
});

router.delete('/faculty/:id', admin, (req, res) => {
  const f = db().prepare('SELECT * FROM faculty WHERE id = ?').get(req.params.id);
  if (!f) throw notFound('Faculty member not found.');
  db().prepare('DELETE FROM faculty WHERE id = ?').run(f.id); // cascades to the login account and its sessions
  logActivity(req.user, 'Faculty Deleted', `ID: ${f.faculty_code}, Name: ${f.name}`);
  reply(req, res);
});

// --------------------------------------------------------------- students --
const insertStudent = (s, passwordHash = null) => {
  const now = nowIso();
  const id = newId('stu');
  db()
    .prepare(
      `INSERT INTO students (id, reg_no, name, email, department, class_name, year, semester, section, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, s.regNo, s.name, s.email, s.department, s.className, s.year, s.semester, s.section, now, now);
  syncRecordLogin({ role: 'student', recordId: id, email: s.email, name: s.name, passwordHash });
};

router.post('/students', staff, async (req, res) => {
  const s = parse(studentSchema, req.body);
  const passwordHash = await loginPasswordHash(req.body);
  tx(() => {
    const dup = db().prepare('SELECT name FROM students WHERE reg_no = ?').get(s.regNo);
    if (dup) throw conflict(`Register number ${s.regNo} already exists (${dup.name}).`, { fields: { regNo: 'Already exists.' } });
    assertEmailFree(s.email);
    insertStudent(s, passwordHash);
  });
  logActivity(req.user, 'Student Added', `Reg No: ${s.regNo}, Name: ${s.name}${passwordHash ? ' (login created)' : ''}`);
  reply(req, res, {}, 201);
});

router.put('/students/:id', staff, async (req, res) => {
  const s = parse(studentSchema, req.body);
  const passwordHash = await loginPasswordHash(req.body);
  const id = req.params.id;
  tx(() => {
    if (!db().prepare('SELECT 1 FROM students WHERE id = ?').get(id)) throw notFound('Student not found.');
    const dup = db().prepare('SELECT id, name FROM students WHERE reg_no = ?').get(s.regNo);
    if (dup && dup.id !== id) throw conflict(`Register number ${s.regNo} already exists (${dup.name}).`, { fields: { regNo: 'Already exists.' } });
    assertEmailFree(s.email, { studentId: id });
    db()
      .prepare(`UPDATE students SET reg_no=?, name=?, email=?, department=?, class_name=?, year=?, semester=?, section=?, updated_at=? WHERE id=?`)
      .run(s.regNo, s.name, s.email, s.department, s.className, s.year, s.semester, s.section, nowIso(), id);
    syncRecordLogin({ role: 'student', recordId: id, email: s.email, name: s.name, passwordHash });
  });
  logActivity(req.user, 'Student Updated', `Reg No: ${s.regNo}, Name: ${s.name}${passwordHash ? ' (password reset)' : ''}`);
  reply(req, res);
});

router.delete('/students/:id', staff, (req, res) => {
  const s = db().prepare('SELECT * FROM students WHERE id = ?').get(req.params.id);
  if (!s) throw notFound('Student not found.');
  // Seat is released (ON DELETE SET NULL); login account is removed (CASCADE).
  db().prepare('DELETE FROM students WHERE id = ?').run(s.id);
  logActivity(req.user, 'Student Deleted', `Reg No: ${s.reg_no}, Name: ${s.name}`);
  reply(req, res);
});

router.post('/students/import', staff, async (req, res) => {
  const { rows } = parse(z.object({ rows: z.array(z.record(z.string(), z.unknown())).min(1, 'The file contains no rows.').max(10000, 'At most 10,000 rows can be imported at once.') }), req.body);
  const skipped = [];
  let added = 0;
  // Optional "Password" column: hash in parallel before the transaction.
  const hashes = await Promise.all(
    rows.map(async (raw) => {
      const pw = raw.password == null ? '' : String(raw.password);
      if (!pw) return { hash: null };
      const ok = passwordSchema.safeParse(pw);
      return ok.success ? { hash: await hashPassword(pw) } : { error: ok.error.issues[0].message };
    }),
  );
  tx(() => {
    const seenReg = new Set();
    const seenEmail = new Set();
    rows.forEach((raw, i) => {
      const r = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v == null ? '' : String(v)]));
      const label = { regNo: r.regNo || '', name: r.name || '' };
      const res = studentSchema.safeParse(r);
      if (!res.success) return skipped.push({ ...label, reason: res.error.issues[0].message });
      const s = res.data;
      if (hashes[i].error) return skipped.push({ ...label, reason: `Password: ${hashes[i].error}` });
      if (hashes[i].hash && !s.email) return skipped.push({ ...label, reason: 'Email is required when a password is given' });
      if (seenReg.has(s.regNo) || db().prepare('SELECT 1 FROM students WHERE reg_no = ?').get(s.regNo)) return skipped.push({ ...label, reason: 'Duplicate register number' });
      if (s.email) {
        if (seenEmail.has(s.email)) return skipped.push({ ...label, reason: 'Duplicate email address' });
        try {
          assertEmailFree(s.email);
        } catch {
          return skipped.push({ ...label, reason: 'Email already in use' });
        }
        seenEmail.add(s.email);
      }
      seenReg.add(s.regNo);
      insertStudent(s, hashes[i].hash);
      added += 1;
    });
  });
  if (added) logActivity(req.user, 'Students Imported', `${added} student records uploaded`);
  reply(req, res, { added, skipped: skipped.slice(0, 500) });
});

// ------------------------------------------------------------------ exams --
function writeExamClasses(examId, classes) {
  db().prepare('DELETE FROM exam_classes WHERE exam_id = ?').run(examId);
  const ins = db().prepare('INSERT INTO exam_classes (id, exam_id, position, class_name, department, year, section, count) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const used = new Set();
  classes.forEach((c, i) => {
    let cid = c.id && !used.has(c.id) && !db().prepare('SELECT 1 FROM exam_classes WHERE id = ?').get(c.id) ? c.id : newId('ec');
    used.add(cid);
    ins.run(cid, examId, i, c.className, c.department, c.year, c.section, c.count);
  });
}

router.post('/exams', staff, (req, res) => {
  const e = parse(examSchema, req.body);
  const id = newId('exam');
  tx(() => {
    const now = nowIso();
    db()
      .prepare(`INSERT INTO exams (id, name, subject_name, subject_code, exam_date, session, start_time, end_time, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, e.name, e.subjectName, e.subjectCode, e.date, e.session, e.startTime, e.endTime, now, now);
    writeExamClasses(id, e.classes);
    db().prepare('UPDATE app_state SET active_exam_id = COALESCE(active_exam_id, ?) WHERE id = 1').run(id);
  });
  logActivity(req.user, 'Exam Configured', e.name);
  reply(req, res, { id }, 201);
});

router.put('/exams/:id', staff, (req, res) => {
  const e = parse(examSchema, req.body);
  const id = req.params.id;
  tx(() => {
    if (!db().prepare('SELECT 1 FROM exams WHERE id = ?').get(id)) throw notFound('Examination not found.');
    db()
      .prepare(`UPDATE exams SET name=?, subject_name=?, subject_code=?, exam_date=?, session=?, start_time=?, end_time=?, updated_at=? WHERE id=?`)
      .run(e.name, e.subjectName, e.subjectCode, e.date, e.session, e.startTime, e.endTime, nowIso(), id);
    writeExamClasses(id, e.classes);
  });
  logActivity(req.user, 'Exam Updated', e.name);
  reply(req, res, { id });
});

router.delete('/exams/:id', staff, (req, res) => {
  const e = db().prepare('SELECT * FROM exams WHERE id = ?').get(req.params.id);
  if (!e) throw notFound('Examination not found.');
  tx(() => {
    db().prepare('DELETE FROM exams WHERE id = ?').run(e.id);
    const next = db().prepare('SELECT id FROM exams ORDER BY exam_date, start_time, created_at LIMIT 1').get();
    db().prepare('UPDATE app_state SET active_exam_id = COALESCE(active_exam_id, ?) WHERE id = 1').run(next?.id ?? null);
  });
  logActivity(req.user, 'Exam Deleted', e.name);
  reply(req, res);
});

router.put('/exams-active', staff, (req, res) => {
  const { examId } = parse(z.object({ examId: z.string().min(1) }), req.body);
  const e = db().prepare('SELECT name FROM exams WHERE id = ?').get(examId);
  if (!e) throw notFound('Examination not found.');
  db().prepare('UPDATE app_state SET active_exam_id = ? WHERE id = 1').run(examId);
  reply(req, res);
});

// ------------------------------------------------------------------ rooms --
router.put('/rooms', staff, (req, res) => {
  const rooms = parse(roomsSchema, req.body?.rooms);
  tx(() => {
    const existing = new Set(db().prepare('SELECT id FROM rooms').all().map((r) => r.id));
    const keep = new Set();
    const now = nowIso();
    // Free the unique room numbers first so rooms can swap numbers safely.
    db().prepare("UPDATE rooms SET room_no = '__tmp_' || id").run();
    rooms.forEach((r, i) => {
      const id = r.id && !keep.has(r.id) ? r.id : newId('room');
      keep.add(id);
      const vals = [r.roomNo, i, r.rows, r.cols, r.benches, r.perBench, r.maxCapacity, now];
      if (existing.has(id)) {
        db().prepare('UPDATE rooms SET room_no=?, position=?, rows=?, cols=?, benches=?, per_bench=?, max_capacity=?, updated_at=? WHERE id=?').run(...vals, id);
      } else {
        db().prepare('INSERT INTO rooms (room_no, position, rows, cols, benches, per_bench, max_capacity, updated_at, id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...vals, id, now);
      }
    });
    existing.forEach((id) => !keep.has(id) && db().prepare('DELETE FROM rooms WHERE id = ?').run(id));
  });
  const capacity = rooms.reduce((a, r) => a + roomCapacity(r).capacity, 0);
  logActivity(req.user, 'Halls Updated', `${rooms.length} room(s), total capacity ${capacity}`);
  reply(req, res);
});

// --------------------------------------------------------------- settings --
router.put('/settings', admin, (req, res) => {
  const { autoPublish } = parse(z.object({ autoPublish: z.boolean() }), req.body);
  db().prepare("INSERT INTO settings (key, value) VALUES ('autoPublish', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(autoPublish));
  logActivity(req.user, 'Settings Updated', `Publish automatically: ${autoPublish ? 'on' : 'off'}`);
  reply(req, res);
});

export default router;
