import { studentGroupKey, toInt } from './helpers.js';

/**
 * Capacity details for one examination room.
 * Benches are laid out in `rows` x `cols`; each bench seats `perBench` students.
 * `benches` may be smaller than rows*cols (e.g. a missing bench at the back).
 * `maxCapacity` (optional, > 0) caps the seats that can actually be used.
 */
export function roomCapacity(room) {
  const rows = toInt(room.rows);
  const cols = toInt(room.cols);
  const grid = rows * cols;
  const benches = room.benches === '' || room.benches == null ? grid : Math.min(toInt(room.benches), grid);
  const perBench = Math.max(1, toInt(room.perBench, 1));
  const raw = benches * perBench;
  const max = toInt(room.maxCapacity);
  const capacity = max > 0 ? Math.min(raw, max) : raw;
  return { rows, cols, benches, perBench, raw, capacity };
}

/** Build the ordered list of seat slots for a room (front row first, left to right). */
export function buildSeats(room) {
  const { rows, cols, benches, perBench, capacity } = roomCapacity(room);
  const seats = [];
  let benchIndex = 0;
  for (let r = 1; r <= rows; r += 1) {
    for (let c = 1; c <= cols; c += 1) {
      benchIndex += 1;
      if (benchIndex > benches) return seats;
      for (let p = 1; p <= perBench; p += 1) {
        if (seats.length >= capacity) return seats;
        seats.push({
          seatNo: seats.length + 1,
          row: r,
          bench: c,
          pos: p,
          col: (c - 1) * perBench + p, // physical column across the room
          studentId: null,
        });
      }
    }
  }
  return seats;
}

/**
 * Generate a seat allocation.
 *  - every student is placed at most once, every seat holds at most one student
 *  - room capacity is respected
 *  - for every seat we pick the class/section group that conflicts least with the
 *    already-seated neighbours (bench-mate / left, front, front diagonals), so that
 *    students of the same class and section are kept apart wherever possible
 *  - students that do not fit are returned as `unallocated`
 */
export function generateAllocation({ students, rooms, groupKeys }) {
  const wanted = new Set(groupKeys);
  const seen = new Set();
  const queues = new Map();
  [...students]
    .sort((a, b) => String(a.regNo).localeCompare(String(b.regNo), undefined, { numeric: true }))
    .forEach((s) => {
      const key = studentGroupKey(s);
      if (!wanted.has(key) || seen.has(s.id)) return;
      seen.add(s.id);
      if (!queues.has(key)) queues.set(key, []);
      queues.get(key).push(s);
    });

  const groups = [...queues.keys()].sort();
  const studentGroup = new Map();
  queues.forEach((list, key) => list.forEach((s) => studentGroup.set(s.id, key)));

  let conflicts = 0;
  const roomResults = rooms.map((room) => {
    const cap = roomCapacity(room);
    const seats = buildSeats(room);
    const at = new Map(); // "row:col" -> group key
    seats.forEach((seat) => {
      const candidates = groups.filter((g) => queues.get(g).length > 0);
      if (!candidates.length) return;
      const nb = (dr, dc) => at.get(`${seat.row + dr}:${seat.col + dc}`);
      const left = nb(0, -1);
      const front = nb(-1, 0);
      const diagL = nb(-1, -1);
      const diagR = nb(-1, 1);
      let best = null;
      let bestScore = Infinity;
      candidates.forEach((g) => {
        const score =
          (left === g ? 100 : 0) + (front === g ? 50 : 0) + (diagL === g ? 10 : 0) + (diagR === g ? 10 : 0)
          - queues.get(g).length / 1000; // prefer the group with most students left
        if (score < bestScore) {
          bestScore = score;
          best = g;
        }
      });
      if (left === best || front === best) conflicts += 1;
      const student = queues.get(best).shift();
      seat.studentId = student.id;
      at.set(`${seat.row}:${seat.col}`, best);
    });
    return {
      roomId: room.id,
      roomNo: room.roomNo,
      rows: cap.rows,
      cols: cap.cols,
      perBench: cap.perBench,
      benches: cap.benches,
      capacity: seats.length,
      seats,
    };
  });

  const unallocated = [];
  groups.forEach((g) => queues.get(g).forEach((s) => unallocated.push(s.id)));

  return { rooms: roomResults, unallocated, groups, conflicts, eligible: seen.size };
}

/** Count adjacent same-group pairs (left/right and front/back) in an allocation room. */
export function countAdjacentConflicts(room, studentsById) {
  const at = new Map();
  room.seats.forEach((s) => {
    if (s.studentId && studentsById[s.studentId]) at.set(`${s.row}:${s.col}`, studentGroupKey(studentsById[s.studentId]));
  });
  let n = 0;
  at.forEach((g, k) => {
    const [r, c] = k.split(':').map(Number);
    if (at.get(`${r}:${c + 1}`) === g) n += 1;
    if (at.get(`${r + 1}:${c}`) === g) n += 1;
  });
  return n;
}

/** Sanity check used after manual edits: no student appears twice. */
export function validateAllocation(allocation) {
  const used = new Set();
  const dupes = [];
  allocation.rooms.forEach((r) =>
    r.seats.forEach((s) => {
      if (!s.studentId) return;
      if (used.has(s.studentId)) dupes.push(s.studentId);
      used.add(s.studentId);
    }),
  );
  allocation.unallocated.forEach((id) => {
    if (used.has(id)) dupes.push(id);
  });
  return dupes;
}
