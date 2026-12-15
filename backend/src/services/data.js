// Read models: map database rows to the JSON shapes the frontend works with.
import { getDb } from '../db/index.js';
import { groupKey } from './allocation.js';

const db = () => getDb();

export function getCollege() {
  const c = db().prepare('SELECT * FROM college WHERE id = 1').get();
  if (!c) return null;
  return {
    name: c.name,
    code: c.code,
    address: c.address,
    academicYear: c.academic_year,
    deptName: c.dept_name,
    deptHead: c.dept_head,
    deptEmail: c.dept_email,
    deptPhone: c.dept_phone,
  };
}

export function getFaculty() {
  return db()
    .prepare(
      `SELECT f.*, u.id AS user_id, u.must_change_password, u.is_active
         FROM faculty f LEFT JOIN users u ON u.faculty_id = f.id
        ORDER BY f.created_at, f.faculty_code`,
    )
    .all()
    .map((f) => ({
      id: f.id,
      name: f.name,
      facultyId: f.faculty_code,
      department: f.department,
      email: f.email,
      assignedClass: f.assigned_class,
      assignedSection: f.assigned_section,
      account: !f.user_id ? 'none' : !f.is_active ? 'disabled' : f.must_change_password ? 'pending' : 'active',
    }));
}

export const mapStudent = (s) => ({
  id: s.id,
  name: s.name,
  regNo: s.reg_no,
  email: s.email || '',
  department: s.department,
  className: s.class_name,
  year: s.year,
  semester: s.semester,
  section: s.section,
});

export function getStudents() {
  return db().prepare('SELECT * FROM students ORDER BY reg_no').all().map(mapStudent);
}

/** Students with sign-in status (staff view). */
export function getStudentsWithAccounts() {
  const accounts = new Map(
    db()
      .prepare('SELECT student_id, must_change_password FROM users WHERE student_id IS NOT NULL')
      .all()
      .map((u) => [u.student_id, u.must_change_password ? 'pending' : 'active']),
  );
  return getStudents().map((s) => ({ ...s, account: accounts.get(s.id) || 'none' }));
}

export function getExams() {
  const classes = db().prepare('SELECT * FROM exam_classes ORDER BY exam_id, position').all();
  const byExam = new Map();
  classes.forEach((c) => {
    if (!byExam.has(c.exam_id)) byExam.set(c.exam_id, []);
    byExam.get(c.exam_id).push({ id: c.id, className: c.class_name, department: c.department, year: c.year, section: c.section, count: c.count });
  });
  return db()
    .prepare('SELECT * FROM exams ORDER BY exam_date, start_time, created_at')
    .all()
    .map((e) => ({
      id: e.id,
      name: e.name,
      subjectName: e.subject_name,
      subjectCode: e.subject_code,
      date: e.exam_date,
      session: e.session,
      startTime: e.start_time,
      endTime: e.end_time,
      classes: byExam.get(e.id) || [],
    }));
}

export const getExam = (id) => getExams().find((e) => e.id === id) || null;

export function getActiveExamId() {
  return db().prepare('SELECT active_exam_id FROM app_state WHERE id = 1').get()?.active_exam_id || null;
}

export const mapRoom = (r) => ({
  id: r.id,
  roomNo: r.room_no,
  rows: r.rows,
  cols: r.cols,
  benches: r.benches,
  perBench: r.per_bench,
  maxCapacity: r.max_capacity == null ? '' : r.max_capacity,
});

export function getRooms() {
  return db().prepare('SELECT * FROM rooms ORDER BY position').all().map(mapRoom);
}

export function getSettings() {
  const rows = db().prepare('SELECT key, value FROM settings').all();
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { autoPublish: m.autoPublish === 'true', separationMode: 'class-section' };
}

export function getActivities(limit = 100) {
  return db()
    .prepare('SELECT * FROM activities ORDER BY id DESC LIMIT ?')
    .all(limit)
    .map((a) => ({ id: `act_${a.id}`, ts: a.ts, activity: a.activity, details: a.details, by: a.actor }));
}

export const currentAllocationRow = () => db().prepare('SELECT * FROM allocations ORDER BY generated_at DESC LIMIT 1').get() || null;

/** Full allocation (staff view), or null when none exists. */
export function getAllocation() {
  const a = currentAllocationRow();
  if (!a) return null;
  const rooms = db().prepare('SELECT * FROM allocation_rooms WHERE allocation_id = ? ORDER BY position').all(a.id);
  const seats = db().prepare('SELECT * FROM seat_assignments WHERE allocation_id = ? ORDER BY allocation_room_id, seat_no').all(a.id);
  const seatsByRoom = new Map(rooms.map((r) => [r.id, []]));
  seats.forEach((s) =>
    seatsByRoom.get(s.allocation_room_id)?.push({ seatNo: s.seat_no, row: s.row_no, bench: s.bench, pos: s.pos, col: s.col_no, studentId: s.student_id }),
  );
  const selectedGroups = JSON.parse(a.selected_groups);
  return {
    id: a.id,
    examId: a.exam_id,
    exam: JSON.parse(a.exam_snapshot),
    selectedGroups,
    selectedRooms: JSON.parse(a.selected_rooms),
    groups: JSON.parse(a.groups),
    eligible: a.eligible,
    conflicts: a.conflicts,
    generatedAt: a.generated_at,
    editedAt: a.edited_at,
    published: !!a.published,
    publishedAt: a.published_at,
    rooms: rooms.map((r) => ({
      roomId: r.room_id,
      roomNo: r.room_no,
      rows: r.rows,
      cols: r.cols,
      perBench: r.per_bench,
      benches: r.benches,
      capacity: r.capacity,
      seats: seatsByRoom.get(r.id),
    })),
    unallocated: unallocatedStudentIds(a.id, selectedGroups),
  };
}

/** Students of the selected class/sections who have no seat in this allocation. */
export function unallocatedStudentIds(allocationId, selectedGroups) {
  const groups = new Set(selectedGroups);
  const seated = new Set(
    db()
      .prepare('SELECT student_id FROM seat_assignments WHERE allocation_id = ? AND student_id IS NOT NULL')
      .all(allocationId)
      .map((r) => r.student_id),
  );
  return db()
    .prepare('SELECT id, class_name, section FROM students ORDER BY reg_no')
    .all()
    .filter((s) => groups.has(groupKey(s.class_name, s.section)) && !seated.has(s.id))
    .map((s) => s.id);
}

export function accountCounts() {
  const rows = db().prepare('SELECT role, COUNT(*) AS n, SUM(must_change_password) AS pending FROM users GROUP BY role').all();
  const out = { admin: 0, faculty: 0, student: 0, pending: 0 };
  rows.forEach((r) => {
    out[r.role] = r.n;
    out.pending += r.pending || 0;
  });
  return out;
}

/** Everything a staff dashboard needs, in the shape of the frontend store. */
export function staffSnapshot(user) {
  const isAdmin = user.role === 'admin';
  return {
    college: getCollege(),
    faculty: isAdmin ? getFaculty() : [],
    facultyCount: db().prepare('SELECT COUNT(*) AS n FROM faculty').get().n,
    students: getStudentsWithAccounts(),
    exams: getExams(),
    activeExamId: getActiveExamId(),
    rooms: getRooms(),
    allocation: getAllocation(),
    activities: getActivities(),
    settings: getSettings(),
    accounts: isAdmin ? accountCounts() : null,
  };
}
