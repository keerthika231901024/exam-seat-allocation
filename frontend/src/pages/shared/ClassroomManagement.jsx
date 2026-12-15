import { useMemo, useState } from 'react';
import { FiGrid, FiSave, FiTrash2, FiPlus, FiAlertTriangle, FiEye } from 'react-icons/fi';
import { useApp } from '../../store/AppContext.jsx';
import { Alert, Card, Field, PageHeader } from '../../components/UI.jsx';
import { roomCapacity, buildSeats } from '../../utils/allocation.js';
import { groupKey, studentGroupKey, toInt, uid } from '../../utils/helpers.js';

const blankRoom = () => ({ id: uid('room'), roomNo: '', rows: '', cols: '', benches: '', perBench: 2, maxCapacity: '' });

export function RoomPreview({ room, compact }) {
  const cap = roomCapacity(room);
  const seats = buildSeats(room);
  const usable = new Set(seats.map((s) => `${s.row}:${s.col}`));
  if (!cap.rows || !cap.cols) return <p className="muted small">Enter rows and columns to preview.</p>;
  return (
    <div className={`room-preview ${compact ? 'compact' : ''}`}>
      <div className="board">Blackboard</div>
      <div className="preview-grid" style={{ gridTemplateColumns: `repeat(${cap.cols}, auto)` }}>
        {Array.from({ length: cap.rows * cap.cols }, (_, i) => {
          const r = Math.floor(i / cap.cols) + 1;
          const c = (i % cap.cols) + 1;
          const exists = i < cap.benches;
          return (
            <div key={i} className={`preview-bench ${exists ? '' : 'missing'}`}>
              {Array.from({ length: cap.perBench }, (_, p) => (
                <span key={p} className={usable.has(`${r}:${(c - 1) * cap.perBench + p + 1}`) ? 'seat-dot' : 'seat-dot off'} />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ClassroomManagement({ role }) {
  const { data, saveRooms, toast } = useApp();
  const [rooms, setRooms] = useState(() => structuredClone(data.rooms));
  const [errors, setErrors] = useState({});
  const [previewId, setPreviewId] = useState(data.rooms[0]?.id);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(rooms) !== JSON.stringify(data.rooms);

  const exam = data.exams.find((e) => e.id === data.activeExamId);
  // count real student records that belong to the current exam's classes/sections
  const examStudents = useMemo(() => {
    if (!exam) return 0;
    const keys = new Set(exam.classes.map((c) => groupKey(c.className, c.section)));
    return data.students.filter((s) => keys.has(studentGroupKey(s))).length;
  }, [exam, data.students]);
  const studentsNeeded = examStudents || data.students.length;

  const totals = useMemo(
    () =>
      rooms.reduce(
        (a, r) => {
          const c = roomCapacity(r);
          return { benches: a.benches + c.benches, seats: a.seats + c.capacity };
        },
        { benches: 0, seats: 0 },
      ),
    [rooms],
  );

  const setCount = (e) => {
    const n = Math.min(50, toInt(e.target.value));
    setRooms((rs) => {
      const next = rs.slice(0, n);
      while (next.length < n) next.push(blankRoom(next.length + 1));
      return next;
    });
  };

  const setRoom = (id, k, v) =>
    setRooms((rs) =>
      rs.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, [k]: v };
        if (k === 'rows' || k === 'cols') {
          // keep benches in sync with the grid unless the user reduced it deliberately
          const oldGrid = toInt(r.rows) * toInt(r.cols);
          if (toInt(r.benches) === oldGrid || r.benches === '') next.benches = toInt(next.rows) * toInt(next.cols);
          else next.benches = Math.min(toInt(r.benches), toInt(next.rows) * toInt(next.cols));
        }
        return next;
      }),
    );

  const save = async () => {
    const er = {};
    const nums = new Set();
    rooms.forEach((r) => {
      const e = [];
      if (!String(r.roomNo).trim()) e.push('Room number is required.');
      else if (nums.has(String(r.roomNo).trim().toUpperCase())) e.push('Duplicate room number.');
      nums.add(String(r.roomNo).trim().toUpperCase());
      if (toInt(r.rows) < 1 || toInt(r.cols) < 1) e.push('Rows and columns must be at least 1.');
      if (toInt(r.perBench) < 1 || toInt(r.perBench) > 4) e.push('Students per bench must be 1–4.');
      if (toInt(r.benches) < 1) e.push('At least one bench is required.');
      if (e.length) er[r.id] = e.join(' ');
    });
    setErrors(er);
    if (Object.keys(er).length) return toast('Please fix the highlighted rooms.', 'error');
    setBusy(true);
    const res = await saveRooms(
      rooms.map((r) => ({
        ...r,
        roomNo: String(r.roomNo).trim(),
        rows: toInt(r.rows, 1),
        cols: toInt(r.cols, 1),
        benches: Math.min(toInt(r.benches, 1), toInt(r.rows, 1) * toInt(r.cols, 1)),
        perBench: toInt(r.perBench, 1),
        maxCapacity: r.maxCapacity === '' ? '' : toInt(r.maxCapacity),
      })),
    );
    setBusy(false);
    if (!res.ok) return toast(res.error, 'error');
    setRooms(structuredClone(res.data.rooms));
    setErrors({});
    toast('Examination rooms saved.');
  };

  const preview = rooms.find((r) => r.id === previewId) || rooms[0];

  return (
    <>
      <PageHeader
        icon={FiGrid}
        title={role === 'faculty' ? 'Classroom Configuration' : 'Classroom Management'}
        subtitle="Configure examination rooms. Every room can have its own layout and seating capacity."
        actions={
          <button type="button" className="btn btn-primary" onClick={save} disabled={!dirty || busy}>
            <FiSave /> {busy ? 'Saving…' : dirty ? 'Save Rooms' : 'Saved'}
          </button>
        }
      />

      <div className="room-summary">
        <div className="summary-tile">
          <span>Examination Rooms</span>
          <div className="count-input">
            <input type="number" min="0" max="50" value={rooms.length} onChange={setCount} aria-label="Number of examination rooms" />
          </div>
        </div>
        <div className="summary-tile">
          <span>Total Benches</span>
          <strong>{totals.benches}</strong>
        </div>
        <div className="summary-tile">
          <span>Total Available Seats</span>
          <strong className="text-green">{totals.seats}</strong>
        </div>
        <div className="summary-tile">
          <span>{examStudents ? 'Students in Current Exam' : 'Registered Students'}</span>
          <strong className={studentsNeeded > totals.seats ? 'text-red' : ''}>{studentsNeeded}</strong>
        </div>
      </div>

      {studentsNeeded > totals.seats ? (
        <Alert type="danger">
          <strong>Insufficient seating capacity.</strong> {studentsNeeded} students need seats but only {totals.seats} seats are available. Add{' '}
          {studentsNeeded - totals.seats} more seat(s) or another room; otherwise some students will remain unallocated.
        </Alert>
      ) : (
        rooms.length > 0 && (
          <Alert type="success">
            Capacity is sufficient: {totals.seats - studentsNeeded} spare seat(s) after seating {studentsNeeded} students.
          </Alert>
        )
      )}
      {dirty && <Alert type="warning">You have unsaved changes to the room configuration.</Alert>}

      <div className="room-cards">
        {rooms.map((r, i) => {
          const cap = roomCapacity(r);
          return (
            <div key={r.id} className={`room-card ${errors[r.id] ? 'invalid' : ''} ${preview?.id === r.id ? 'selected' : ''}`}>
              <header>
                <span className="room-badge">Room {i + 1}</span>
                <div>
                  <button type="button" className="icon-btn" title="Preview layout" onClick={() => setPreviewId(r.id)}>
                    <FiEye />
                  </button>
                  <button type="button" className="icon-btn danger" title="Remove room" onClick={() => setRooms((rs) => rs.filter((x) => x.id !== r.id))}>
                    <FiTrash2 />
                  </button>
                </div>
              </header>
              <div className="form-grid compact">
                <Field label="Room Number">
                  <input value={r.roomNo} onChange={(e) => setRoom(r.id, 'roomNo', e.target.value)} />
                </Field>
                <Field label="Rows">
                  <input type="number" min="1" max="30" value={r.rows} onChange={(e) => setRoom(r.id, 'rows', e.target.value)} />
                </Field>
                <Field label="Columns">
                  <input type="number" min="1" max="12" value={r.cols} onChange={(e) => setRoom(r.id, 'cols', e.target.value)} />
                </Field>
                <Field label="Benches" hint={`Max ${cap.rows * cap.cols}`}>
                  <input type="number" min="1" max={cap.rows * cap.cols} value={r.benches} onChange={(e) => setRoom(r.id, 'benches', e.target.value)} />
                </Field>
                <Field label="Students / Bench">
                  <select value={r.perBench} onChange={(e) => setRoom(r.id, 'perBench', e.target.value)}>
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Max Capacity" hint="Optional limit">
                  <input type="number" min="0" placeholder={String(cap.raw)} value={r.maxCapacity} onChange={(e) => setRoom(r.id, 'maxCapacity', e.target.value)} />
                </Field>
              </div>
              {errors[r.id] && (
                <p className="field-error">
                  <FiAlertTriangle /> {errors[r.id]}
                </p>
              )}
              <div className="room-cap">
                <span>
                  {cap.benches} benches × {cap.perBench}
                </span>
                <strong>Capacity: {cap.capacity}</strong>
              </div>
              <RoomPreview room={r} compact />
            </div>
          );
        })}
        <button type="button" className="room-card add-card" onClick={() => setRooms((rs) => [...rs, blankRoom(rs.length + 1)])}>
          <FiPlus />
          <span>Add Room</span>
        </button>
      </div>

      {preview && (
        <Card title={`Layout Preview – Room ${preview.roomNo}`} icon={FiEye}>
          <RoomPreview room={preview} />
        </Card>
      )}
    </>
  );
}
