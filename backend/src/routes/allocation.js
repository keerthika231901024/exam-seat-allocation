import { Router } from 'express';
import { z } from 'zod';
import { getDb, tx } from '../db/index.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { logActivity } from '../lib/activity.js';
import { newId, nowIso } from '../lib/security.js';
import { parse } from '../lib/validate.js';
import { requireRole } from '../middleware/auth.js';
import { generateAllocation, groupKey } from '../services/allocation.js';
import { currentAllocationRow, getExam, getSettings, mapRoom, mapStudent, staffSnapshot } from '../services/data.js';

const router = Router();
router.use(requireRole('admin', 'faculty'));
const db = () => getDb();
const reply = (req, res, extra = {}) => res.json({ ok: true, ...extra, data: staffSnapshot(req.user) });

const seatLabel = (roomNo, seatNo) => `${roomNo}-${String(seatNo).padStart(2, '0')}`;

// ---------------------------------------------------------------- generate --
router.post('/generate', (req, res) => {
  const body = parse(
    z.object({
      examId: z.string({ error: 'Select an examination first.' }).min(1, 'Select an examination first.'),
      groups: z.array(z.string().max(120)).min(1, 'Select at least one class / section.').max(200),
      roomIds: z.array(z.string().max(80)).min(1, 'Select at least one examination room.').max(50),
    }),
    req.body,
  );
  const exam = getExam(body.examId);
  if (!exam) throw notFound('Examination not found.');
  const examGroups = new Set(exam.classes.map((c) => groupKey(c.className, c.section)));
  const groups = [...new Set(body.groups)];
  if (groups.some((g) => !examGroups.has(g))) throw badRequest('Only classes participating in this examination can be selected.');

  const roomRows = db().prepare('SELECT * FROM rooms ORDER BY position').all();
  const wanted = new Set(body.roomIds);
  const rooms = roomRows.filter((r) => wanted.has(r.id)).map(mapRoom);
  if (rooms.length !== wanted.size) throw badRequest('One or more selected rooms no longer exist. Refresh the page and try again.');

  const students = db().prepare('SELECT * FROM students').all().map(mapStudent);
  const result = generateAllocation({ students, rooms, groupKeys: groups });
  if (!result.eligible) throw badRequest('No students are registered for the selected classes / sections.');

  const allocated = result.eligible - result.unallocated.length;
  const autoPublish = getSettings().autoPublish;
  const id = newId('alloc');
  tx(() => {
    db().prepare('DELETE FROM allocations').run(); // one current arrangement; cascades to rooms and seats
    const now = nowIso();
    db()
      .prepare(
        `INSERT INTO allocations (id, exam_id, exam_snapshot, selected_groups, selected_rooms, groups, eligible, conflicts, published, published_at, generated_at, generated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, exam.id, JSON.stringify(exam), JSON.stringify(groups), JSON.stringify(rooms.map((r) => r.id)), JSON.stringify(result.groups), result.eligible, result.conflicts, autoPublish ? 1 : 0, autoPublish ? now : null, now, req.user.name);
    const insRoom = db().prepare(
      'INSERT INTO allocation_rooms (id, allocation_id, position, room_id, room_no, rows, cols, per_bench, benches, capacity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const insSeat = db().prepare(
      'INSERT INTO seat_assignments (allocation_id, allocation_room_id, seat_no, row_no, col_no, bench, pos, student_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    result.rooms.forEach((r, i) => {
      const arId = newId('ar');
      insRoom.run(arId, id, i, r.roomId, r.roomNo, r.rows, r.cols, r.perBench, r.benches, r.capacity);
      r.seats.forEach((s) => insSeat.run(id, arId, s.seatNo, s.row, s.col, s.bench, s.pos, s.studentId));
    });
  });
  logActivity(req.user, 'Seat Allocation', `${allocated} students allocated for ${exam.name}`);
  if (autoPublish) logActivity(req.user, 'Allocation Published', exam.name);
  reply(req, res, { eligible: result.eligible, allocated, unallocated: result.unallocated.length });
});

// ------------------------------------------------------------ manual edits --
// The client sends the seats it changed; the server checks every rule again:
// seats must exist, students must belong to the selected classes, nobody may
// be seated twice. Capacity cannot be exceeded because seats are fixed.
router.put('/seats', (req, res) => {
  const body = parse(
    z.object({
      action: z.enum(['Seats Swapped', 'Seat Edited']).optional().default('Seat Edited'),
      changes: z
        .array(z.object({ roomId: z.string().max(80), seatNo: z.number().int().min(1).max(2000), studentId: z.string().max(80).nullable() }))
        .min(1, 'No seat changes were sent.')
        .max(5000),
    }),
    req.body,
  );
  const alloc = currentAllocationRow();
  if (!alloc) throw notFound('There is no seat allocation to edit. Generate one first.');
  const groups = new Set(JSON.parse(alloc.selected_groups));

  const seats = db()
    .prepare(
      `SELECT sa.allocation_room_id, sa.seat_no, sa.student_id, ar.room_id, ar.room_no
         FROM seat_assignments sa JOIN allocation_rooms ar ON ar.id = sa.allocation_room_id
        WHERE sa.allocation_id = ?`,
    )
    .all(alloc.id);
  const key = (roomId, seatNo) => `${roomId}#${seatNo}`;
  const state = new Map(seats.map((s) => [key(s.room_id, s.seat_no), s]));
  const before = new Map(seats.map((s) => [key(s.room_id, s.seat_no), s.student_id]));
  const students = new Map(db().prepare('SELECT * FROM students').all().map((s) => [s.id, s]));

  const changed = new Map();
  body.changes.forEach((c) => {
    const k = key(c.roomId, c.seatNo);
    const seat = state.get(k);
    if (!seat) throw badRequest(`Seat ${c.seatNo} does not exist in this room.`);
    if (c.studentId) {
      const st = students.get(c.studentId);
      if (!st) throw badRequest('That student no longer exists.');
      if (!groups.has(groupKey(st.class_name, st.section))) throw badRequest(`${st.reg_no} is not part of the classes selected for this allocation.`);
    }
    changed.set(k, c.studentId);
  });

  // final state must not seat any student twice
  const seen = new Set();
  for (const [k, s] of state) {
    const sid = changed.has(k) ? changed.get(k) : s.student_id;
    if (!sid) continue;
    if (seen.has(sid)) throw conflict('That change would seat a student twice – cancelled.');
    seen.add(sid);
  }

  const notes = [];
  tx(() => {
    const set = db().prepare('UPDATE seat_assignments SET student_id = ? WHERE allocation_room_id = ? AND seat_no = ?');
    // two passes so swaps never trip the UNIQUE(allocation, student) constraint mid-way
    changed.forEach((_, k) => set.run(null, state.get(k).allocation_room_id, state.get(k).seat_no));
    changed.forEach((sid, k) => {
      const s = state.get(k);
      set.run(sid, s.allocation_room_id, s.seat_no);
      const prev = before.get(k);
      if (prev !== sid) {
        const label = seatLabel(s.room_no, s.seat_no);
        if (sid) notes.push(`${students.get(sid)?.reg_no} → ${label}`);
        else if (prev && !seen.has(prev)) notes.push(`${students.get(prev)?.reg_no} removed from ${label}`);
      }
    });
    db().prepare('UPDATE allocations SET edited_at = ? WHERE id = ?').run(nowIso(), alloc.id);
  });
  if (notes.length) logActivity(req.user, body.action, notes.join(', '));
  reply(req, res);
});

// ----------------------------------------------------------------- publish --
router.post('/publish', (req, res) => {
  const { published } = parse(z.object({ published: z.boolean() }), req.body);
  const alloc = currentAllocationRow();
  if (!alloc) throw notFound('There is no seat allocation to publish. Generate one first.');
  db().prepare('UPDATE allocations SET published = ?, published_at = ? WHERE id = ?').run(published ? 1 : 0, published ? nowIso() : null, alloc.id);
  logActivity(req.user, published ? 'Allocation Published' : 'Allocation Unpublished', JSON.parse(alloc.exam_snapshot).name);
  reply(req, res);
});

router.delete('/', (req, res) => {
  const n = db().prepare('DELETE FROM allocations').run().changes;
  if (n) logActivity(req.user, 'Allocation Cleared', 'Seat allocation removed');
  reply(req, res);
});

export default router;
