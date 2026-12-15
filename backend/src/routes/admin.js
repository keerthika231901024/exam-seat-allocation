// Administrator data management: backup, restore and clearing operational data.
// User accounts and password hashes are never exported.
import { Router } from 'express';
import { z } from 'zod';
import { getDb, tx } from '../db/index.js';
import { badRequest } from '../lib/errors.js';
import { logActivity } from '../lib/activity.js';
import { newId, nowIso } from '../lib/security.js';
import { collegeSchema, examSchema, facultySchema, parse, roomsSchema, studentSchema } from '../lib/validate.js';
import { destroyAllSessions, requireRole } from '../middleware/auth.js';
import { getActiveExamId, getAllocation, getCollege, getExams, getFaculty, getRooms, getSettings, getStudents, staffSnapshot } from '../services/data.js';

const router = Router();
router.use(requireRole('admin'));
const db = () => getDb();
const FORMAT = 'exam-seat-allocation-backup';

router.get('/backup', (req, res) => {
  const allocation = getAllocation();
  if (allocation) delete allocation.unallocated;
  const body = {
    format: FORMAT,
    version: 1,
    exportedAt: nowIso(),
    college: getCollege(),
    faculty: getFaculty().map(({ account, ...f }) => f),
    students: getStudents(),
    exams: getExams(),
    activeExamId: getActiveExamId(),
    rooms: getRooms(),
    allocation,
    settings: getSettings(),
  };
  logActivity(req.user, 'Backup Downloaded', `${body.students.length} students, ${body.rooms.length} rooms`);
  res.setHeader('Content-Disposition', `attachment; filename="seat_allocation_backup_${body.exportedAt.slice(0, 10)}.json"`);
  res.setHeader('Cache-Control', 'no-store');
  res.json(body);
});

const withId = (schema, prefix) => z.intersection(z.object({ id: z.string().regex(new RegExp(`^${prefix}_[A-Za-z0-9_]{4,64}$`), 'Invalid record id in backup.') }), schema);

router.post('/restore', (req, res) => {
  if (req.body?.format !== FORMAT) throw badRequest('That file is not a valid backup.');
  const b = parse(
    z.object({
      college: collegeSchema.nullable().optional(),
      faculty: z.array(withId(facultySchema, 'fac')).max(5000),
      students: z.array(withId(studentSchema, 'stu')).max(50000),
      exams: z.array(withId(examSchema, 'exam')).max(1000),
      activeExamId: z.string().nullable().optional(),
      rooms: roomsSchema,
      allocation: z.any().optional(),
      settings: z.object({ autoPublish: z.boolean().optional() }).partial().optional(),
    }),
    req.body,
  );
  try {
    tx(() => restore(b));
  } catch (err) {
    if (String(err.code || '').startsWith('SQLITE_CONSTRAINT')) throw badRequest('The backup contains duplicate register numbers, faculty IDs, room numbers or emails.');
    throw err;
  }
  logActivity(req.user, 'Backup Restored', `${b.students.length} students, ${b.faculty.length} faculty, ${b.rooms.length} rooms, ${b.exams.length} exams`);
  res.json({ ok: true, data: staffSnapshot(req.user) });
});

function restore(b) {
  const now = nowIso();
  const D = db();

  // college
  D.prepare('DELETE FROM college').run();
  if (b.college) {
    const c = b.college;
    D.prepare('INSERT INTO college (id, name, code, address, academic_year, dept_name, dept_head, dept_email, dept_phone, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      c.name, c.code, c.address, c.academicYear, c.deptName, c.deptHead, c.deptEmail || '', c.deptPhone, now,
    );
  }

  // faculty and students are upserted by id so existing login accounts stay linked
  const fIds = new Set(b.faculty.map((f) => f.id));
  D.prepare('SELECT id FROM faculty').all().forEach((r) => !fIds.has(r.id) && D.prepare('DELETE FROM faculty WHERE id = ?').run(r.id));
  D.prepare("UPDATE faculty SET faculty_code = '__tmp_' || id, email = '__tmp_' || id || '@invalid'").run();
  b.faculty.forEach((f) => {
    D.prepare(
      `INSERT INTO faculty (id, name, faculty_code, department, email, assigned_class, assigned_section, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, faculty_code=excluded.faculty_code, department=excluded.department, email=excluded.email,
         assigned_class=excluded.assigned_class, assigned_section=excluded.assigned_section, updated_at=excluded.updated_at`,
    ).run(f.id, f.name, f.facultyId, f.department, f.email, f.assignedClass, f.assignedSection, now, now);
  });

  const sIds = new Set(b.students.map((s) => s.id));
  D.prepare('SELECT id FROM students').all().forEach((r) => !sIds.has(r.id) && D.prepare('DELETE FROM students WHERE id = ?').run(r.id));
  D.prepare("UPDATE students SET reg_no = '__tmp_' || id, email = NULL").run();
  b.students.forEach((s) => {
    D.prepare(
      `INSERT INTO students (id, reg_no, name, email, department, class_name, year, semester, section, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET reg_no=excluded.reg_no, name=excluded.name, email=excluded.email, department=excluded.department,
         class_name=excluded.class_name, year=excluded.year, semester=excluded.semester, section=excluded.section, updated_at=excluded.updated_at`,
    ).run(s.id, s.regNo, s.name, s.email, s.department, s.className, s.year, s.semester, s.section, now, now);
  });

  // linked accounts whose email changed must verify again; students without email lose access
  D.prepare(
    `SELECT u.id, u.email, u.role, COALESCE(f.email, s.email) AS record_email, COALESCE(f.name, s.name) AS record_name
       FROM users u LEFT JOIN faculty f ON f.id = u.faculty_id LEFT JOIN students s ON s.id = u.student_id
      WHERE u.role IN ('faculty', 'student')`,
  )
    .all()
    .forEach((u) => {
      if (!u.record_email) {
        D.prepare('DELETE FROM users WHERE id = ?').run(u.id);
      } else if (u.record_email.toLowerCase() !== u.email.toLowerCase()) {
        D.prepare('UPDATE users SET email = ?, name = ?, google_sub = NULL, updated_at = ? WHERE id = ?').run(u.record_email, u.record_name, now, u.id);
        destroyAllSessions(u.id);
      } else {
        D.prepare('UPDATE users SET name = ? WHERE id = ?').run(u.record_name, u.id);
      }
    });

  // exams
  D.prepare('DELETE FROM exams').run();
  b.exams.forEach((e) => {
    D.prepare('INSERT INTO exams (id, name, subject_name, subject_code, exam_date, session, start_time, end_time, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      e.id, e.name, e.subjectName, e.subjectCode, e.date, e.session, e.startTime, e.endTime, now, now,
    );
    e.classes.forEach((c, i) =>
      D.prepare('INSERT INTO exam_classes (id, exam_id, position, class_name, department, year, section, count) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        newId('ec'), e.id, i, c.className, c.department, c.year, c.section, c.count,
      ),
    );
  });
  const active = b.exams.find((e) => e.id === b.activeExamId)?.id || b.exams[0]?.id || null;
  D.prepare('UPDATE app_state SET active_exam_id = ? WHERE id = 1').run(active);

  // rooms
  D.prepare('DELETE FROM rooms').run();
  b.rooms.forEach((r, i) =>
    D.prepare('INSERT INTO rooms (id, room_no, position, rows, cols, benches, per_bench, max_capacity, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      r.id || newId('room'), r.roomNo, i, r.rows, r.cols, r.benches, r.perBench, r.maxCapacity, now, now,
    ),
  );

  // allocation (seats whose student no longer exists become empty)
  D.prepare('DELETE FROM allocations').run();
  const a = b.allocation;
  if (a && Array.isArray(a.rooms) && a.exam && typeof a.exam === 'object') {
    const id = newId('alloc');
    const json = (v) => JSON.stringify(Array.isArray(v) ? v.map(String).slice(0, 500) : []);
    D.prepare(
      `INSERT INTO allocations (id, exam_id, exam_snapshot, selected_groups, selected_rooms, groups, eligible, conflicts, published, published_at, generated_at, edited_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id, String(a.examId || ''), JSON.stringify(examSchema.parse(a.exam)), json(a.selectedGroups), json(a.selectedRooms), json(a.groups),
      Number(a.eligible) || 0, Number(a.conflicts) || 0, a.published ? 1 : 0, a.published ? String(a.publishedAt || now) : null, String(a.generatedAt || now), a.editedAt ? String(a.editedAt) : null,
    );
    const used = new Set();
    const int = (v, min, max) => Math.min(max, Math.max(min, parseInt(v, 10) || min));
    a.rooms.slice(0, 50).forEach((r, i) => {
      const arId = newId('ar');
      D.prepare('INSERT INTO allocation_rooms (id, allocation_id, position, room_id, room_no, rows, cols, per_bench, benches, capacity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        arId, id, i, String(r.roomId || arId), String(r.roomNo || '').slice(0, 20), int(r.rows, 1, 30), int(r.cols, 1, 12), int(r.perBench, 1, 4), int(r.benches, 1, 360), int(r.capacity, 0, 1440),
      );
      (Array.isArray(r.seats) ? r.seats.slice(0, 1440) : []).forEach((s) => {
        const sid = typeof s.studentId === 'string' && sIds.has(s.studentId) && !used.has(s.studentId) ? s.studentId : null;
        if (sid) used.add(sid);
        D.prepare('INSERT OR IGNORE INTO seat_assignments (allocation_id, allocation_room_id, seat_no, row_no, col_no, bench, pos, student_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
          id, arId, int(s.seatNo, 1, 2000), int(s.row, 1, 30), int(s.col, 1, 48), int(s.bench, 1, 12), int(s.pos, 1, 4), sid,
        );
      });
    });
  }

  D.prepare("INSERT INTO settings (key, value) VALUES ('autoPublish', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(!!b.settings?.autoPublish));
}

router.post('/clear', (req, res) => {
  parse(z.object({ confirm: z.literal(true, { error: 'Confirmation is required.' }) }), req.body);
  tx(() => {
    ['allocations', 'exam_classes', 'exams', 'rooms', 'students', 'faculty', 'college', 'settings', 'activities'].forEach((t) => db().prepare(`DELETE FROM ${t}`).run());
    db().prepare('UPDATE app_state SET active_exam_id = NULL WHERE id = 1').run();
  });
  logActivity(req.user, 'All Data Cleared', 'Operational records deleted by the administrator');
  res.json({ ok: true, data: staffSnapshot(req.user) });
});

export default router;
