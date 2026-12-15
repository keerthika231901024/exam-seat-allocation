// Student portal: a student can read only their own record and published seat.
import { Router } from 'express';
import { getDb } from '../db/index.js';
import { notFound } from '../lib/errors.js';
import { requireRole } from '../middleware/auth.js';
import { currentAllocationRow, getCollege, mapStudent } from '../services/data.js';

const router = Router();

router.get('/me', requireRole('student'), (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM students WHERE id = ?').get(req.user.studentRecordId);
  if (!row) throw notFound('Your student record could not be found. It may have been removed by the administrator.');
  const { email, ...student } = mapStudent(row);

  const alloc = currentAllocationRow();
  const out = { student, college: getCollege(), published: !!alloc?.published, examName: null, seat: null };
  if (!alloc?.published) return res.json(out);

  const exam = JSON.parse(alloc.exam_snapshot);
  out.examName = exam.name;
  const mine = db
    .prepare(
      `SELECT sa.seat_no, sa.row_no, sa.col_no, sa.bench, sa.pos, ar.id AS ar_id, ar.room_no, ar.rows, ar.cols, ar.per_bench, ar.benches, ar.capacity
         FROM seat_assignments sa JOIN allocation_rooms ar ON ar.id = sa.allocation_room_id
        WHERE sa.allocation_id = ? AND sa.student_id = ?`,
    )
    .get(alloc.id, row.id);
  if (!mine) return res.json(out);

  // Room layout without any other student's identity: occupied seats are just "x".
  const layout = db
    .prepare('SELECT seat_no, row_no, col_no, bench, pos, student_id FROM seat_assignments WHERE allocation_room_id = ? ORDER BY seat_no')
    .all(mine.ar_id)
    .map((s) => ({
      seatNo: s.seat_no,
      row: s.row_no,
      col: s.col_no,
      bench: s.bench,
      pos: s.pos,
      studentId: s.student_id ? (s.seat_no === mine.seat_no ? 'me' : 'x') : null,
    }));

  out.seat = {
    exam: {
      name: exam.name,
      subjectName: exam.subjectName,
      subjectCode: exam.subjectCode,
      date: exam.date,
      session: exam.session,
      startTime: exam.startTime,
      endTime: exam.endTime,
    },
    room: { roomNo: mine.room_no, rows: mine.rows, cols: mine.cols, perBench: mine.per_bench, benches: mine.benches, capacity: mine.capacity, seats: layout },
    seat: { seatNo: mine.seat_no, row: mine.row_no, col: mine.col_no, bench: mine.bench, pos: mine.pos },
  };
  res.json(out);
});

export default router;
