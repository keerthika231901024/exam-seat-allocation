import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiPlay, FiRefreshCw, FiSend, FiPrinter, FiDownload, FiEdit3, FiRepeat, FiUserX, FiCheckCircle, FiAlertTriangle, FiXCircle, FiFileText,
} from 'react-icons/fi';
import { MdEventSeat } from 'react-icons/md';
import { useApp } from '../../store/AppContext.jsx';
import { Alert, Card, ConfirmDialog, EmptyState, Field, Modal, PageHeader } from '../../components/UI.jsx';
import SeatingGrid, { ColorLegend } from '../../components/SeatingGrid.jsx';
import { countAdjacentConflicts, roomCapacity, validateAllocation } from '../../utils/allocation.js';
import { formatDate, formatDateTime, formatTime, groupKey, groupLabel, seatLabel, studentGroupKey } from '../../utils/helpers.js';
import { examLines, exportExcel, exportSeatingPDF } from '../../utils/exporters.js';

export default function SeatAllocation({ role }) {
  const { data, generateAllocation: runAllocation, editSeats, publishAllocation, clearAllocation, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const base = role === 'admin' ? '/admin' : '/faculty';
  const alloc = data.allocation;
  const studentsById = useMemo(() => Object.fromEntries(data.students.map((s) => [s.id, s])), [data.students]);

  // ---------- selection ----------
  const [examId, setExamId] = useState(alloc?.examId || data.activeExamId || data.exams[0]?.id || '');
  const exam = data.exams.find((e) => e.id === examId);

  const groupCounts = useMemo(() => {
    const m = {};
    data.students.forEach((s) => {
      const k = studentGroupKey(s);
      m[k] = (m[k] || 0) + 1;
    });
    return m;
  }, [data.students]);

  const availableGroups = useMemo(() => {
    const keys = exam ? exam.classes.map((c) => groupKey(c.className, c.section)) : [];
    return [...new Set(keys)];
  }, [exam]);

  const [groupSel, setGroupSel] = useState(() => new Set(alloc?.selectedGroups || availableGroups));
  const [roomSel, setRoomSel] = useState(() => new Set(alloc?.selectedRooms || data.rooms.map((r) => r.id)));

  useEffect(() => {
    if (!alloc || alloc.examId !== examId) setGroupSel(new Set(availableGroups));
  }, [examId, availableGroups]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (set, setter, key) => {
    const n = new Set(set);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    setter(n);
  };

  const eligible = [...groupSel].reduce((a, g) => a + (groupCounts[g] || 0), 0);
  const selectedRooms = data.rooms.filter((r) => roomSel.has(r.id));
  const selectedCapacity = selectedRooms.reduce((a, r) => a + roomCapacity(r).capacity, 0);

  // ---------- generation ----------
  const [confirmRegen, setConfirmRegen] = useState(false);
  const generate = async () => {
    if (!exam) return toast('Select an examination first.', 'error');
    if (!groupSel.size) return toast('Select at least one class / section.', 'error');
    if (!selectedRooms.length) return toast('Select at least one examination room.', 'error');
    if (!eligible) return toast('No students are registered for the selected classes / sections.', 'error');
    setBusy(true);
    const res = await runAllocation(exam.id, [...groupSel], selectedRooms.map((r) => r.id));
    setBusy(false);
    if (!res.ok) return toast(res.error, 'error');
    setRoomIdx(0);
    setMode(null);
    setSelected(null);
    if (res.unallocated) toast(`${res.unallocated} student(s) could not be seated – insufficient seats available. Add rooms and regenerate.`, 'error');
    else toast(`Seats generated for all ${res.eligible} students.`);
  };

  // ---------- viewing / editing ----------
  const [roomIdx, setRoomIdx] = useState(0);
  const [mode, setMode] = useState(null); // 'swap' | 'edit' | null
  const [selected, setSelected] = useState(null); // seatNo selected for swapping
  const [editSeat, setEditSeat] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const room = alloc?.rooms[Math.min(roomIdx, (alloc?.rooms.length || 1) - 1)];

  const seatedIds = useMemo(() => {
    const s = new Set();
    alloc?.rooms.forEach((r) => r.seats.forEach((x) => x.studentId && s.add(x.studentId)));
    return s;
  }, [alloc]);

  const unseated = useMemo(() => {
    if (!alloc) return [];
    const groups = new Set(alloc.selectedGroups);
    return data.students
      .filter((s) => groups.has(studentGroupKey(s)) && !seatedIds.has(s.id))
      .sort((a, b) => a.regNo.localeCompare(b.regNo, undefined, { numeric: true }));
  }, [alloc, data.students, seatedIds]);

  const groupsInAlloc = useMemo(() => {
    if (!alloc) return [];
    const extra = data.students.filter((s) => seatedIds.has(s.id)).map(studentGroupKey);
    return [...new Set([...alloc.groups, ...extra])].sort();
  }, [alloc, data.students, seatedIds]);

  /** Send only the seats that changed; the server re-validates everything. */
  const commitRooms = async (rooms, activity) => {
    const dupes = validateAllocation({ rooms, unallocated: [] });
    if (dupes.length) {
      toast('That change would seat a student twice – cancelled.', 'error');
      return false;
    }
    const changes = [];
    rooms.forEach((r, i) =>
      r.seats.forEach((s, j) => {
        const before = alloc.rooms[i].seats[j];
        if ((before?.studentId || null) !== (s.studentId || null)) changes.push({ roomId: r.roomId, seatNo: s.seatNo, studentId: s.studentId || null });
      }),
    );
    if (!changes.length) return true;
    setBusy(true);
    const res = await editSeats(changes, activity);
    setBusy(false);
    if (!res.ok) toast(res.error, 'error');
    return res.ok;
  };

  const replaceSeat = (rooms, rIdx, seatNo, studentId) =>
    rooms.map((r, i) => (i !== rIdx ? r : { ...r, seats: r.seats.map((s) => (s.seatNo === seatNo ? { ...s, studentId } : s)) }));

  const rIdx = alloc ? alloc.rooms.indexOf(room) : -1;

  const onSeatClick = async (seat) => {
    if (busy) return;
    if (mode === 'edit') return setEditSeat(seat);
    if (mode !== 'swap') return;
    if (selected == null) {
      if (!seat.studentId) return toast('Select an occupied seat first, then the seat to swap or move to.', 'info');
      return setSelected(seat.seatNo);
    }
    if (selected === seat.seatNo) return setSelected(null);
    const a = room.seats.find((s) => s.seatNo === selected);
    let rooms = replaceSeat(alloc.rooms, rIdx, a.seatNo, seat.studentId);
    rooms = replaceSeat(rooms, rIdx, seat.seatNo, a.studentId);
    const sa = studentsById[a.studentId];
    const sb = studentsById[seat.studentId];
    setSelected(null);
    if (!(await commitRooms(rooms, 'Seats Swapped'))) return;
    toast(sb ? `Swapped ${sa?.name} and ${sb.name}.` : `Moved ${sa?.name} to seat ${seatLabel(room.roomNo, seat.seatNo)}.`);
  };

  const [editChoice, setEditChoice] = useState('');
  useEffect(() => setEditChoice(''), [editSeat]);
  const applyEdit = async (action) => {
    const st = editSeat.studentId ? studentsById[editSeat.studentId] : null;
    const label = seatLabel(room.roomNo, editSeat.seatNo);
    if (action === 'remove') {
      if (!(await commitRooms(replaceSeat(alloc.rooms, rIdx, editSeat.seatNo, null), 'Seat Edited'))) return;
      toast(`${st?.name} removed from seat ${label}.`, 'info');
    } else if (action === 'assign') {
      if (!editChoice) return toast('Choose a student to assign.', 'error');
      const who = studentsById[editChoice];
      if (!(await commitRooms(replaceSeat(alloc.rooms, rIdx, editSeat.seatNo, editChoice), 'Seat Edited'))) return;
      toast(`${who.name} assigned to seat ${label}.`);
    }
    setEditSeat(null);
  };

  const publish = async (value) => {
    setBusy(true);
    const res = await publishAllocation(value);
    setBusy(false);
    if (!res.ok) return toast(res.error, 'error');
    toast(value ? 'Allocation published – students can now view their seats.' : 'Allocation withdrawn from the student portal.', value ? 'success' : 'info');
  };

  const downloadExcel = () => {
    const cols = ['Seat No', 'Row', 'Column', 'Bench', 'Register No', 'Student Name', 'Class', 'Section', 'Department'];
    const preface = [[alloc.exam.name], ...examLines(alloc.exam).map((l) => [l]), []];
    exportExcel({
      filename: `Seating_${alloc.exam.subjectCode || 'Exam'}.xlsx`,
      sheets: [
        ...alloc.rooms.map((r) => ({
          name: `Room ${r.roomNo}`,
          preface: [...preface, [`Room ${r.roomNo} · Capacity ${r.capacity}`], []],
          columns: cols,
          rows: r.seats.map((s) => {
            const st = studentsById[s.studentId];
            return [seatLabel(r.roomNo, s.seatNo), s.row, s.col, s.bench, st?.regNo || '', st?.name || 'EMPTY', st?.className || '', st?.section || '', st?.department || ''];
          }),
        })),
        {
          name: 'Unallocated',
          preface,
          columns: ['Register No', 'Student Name', 'Class', 'Section', 'Department'],
          rows: unseated.map((s) => [s.regNo, s.name, s.className, s.section, s.department]),
        },
      ],
    });
  };

  const roomCounts = (r) => {
    const m = {};
    r.seats.forEach((s) => {
      const st = studentsById[s.studentId];
      if (st) m[studentGroupKey(st)] = (m[studentGroupKey(st)] || 0) + 1;
    });
    return m;
  };

  const totalAllocated = seatedIds.size;
  const conflicts = alloc ? alloc.rooms.reduce((a, r) => a + countAdjacentConflicts(r, studentsById), 0) : 0;
  const staleRooms = alloc
    ? alloc.rooms.some((r) => {
        const cur = data.rooms.find((x) => x.id === r.roomId);
        return !cur || roomCapacity(cur).capacity !== r.capacity || cur.roomNo !== r.roomNo || roomCapacity(cur).rows !== r.rows;
      })
    : false;

  if (!data.exams.length || !data.rooms.length) {
    return (
      <>
        <PageHeader icon={MdEventSeat} title="Seat Allocation" subtitle="Automatically generate examination seating arrangements." />
        <Card>
          <EmptyState
            title="Setup required"
            text={`Before allocating seats, configure ${!data.exams.length ? 'an examination' : ''}${!data.exams.length && !data.rooms.length ? ' and ' : ''}${!data.rooms.length ? 'examination rooms' : ''}.`}
            action={
              <div className="btn-row">
                {!data.exams.length && (
                  <Link className="btn btn-primary" to={`${base}/${role === 'admin' ? 'exams' : 'classes'}`}>
                    Configure Examination
                  </Link>
                )}
                {!data.rooms.length && (
                  <Link className="btn btn-primary" to={`${base}/classrooms`}>
                    Configure Rooms
                  </Link>
                )}
              </div>
            }
          />
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader icon={MdEventSeat} title="Seat Allocation" subtitle="Select the examination, classes and rooms, then generate a seating arrangement." />

      <div className="no-print">
        <Card title="Allocation Setup" icon={FiPlay}>
          <div className="alloc-setup">
            <div className="alloc-col">
              <Field label="Examination">
                <select value={examId} onChange={(e) => setExamId(e.target.value)}>
                  {data.exams.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} – {e.subjectCode}
                    </option>
                  ))}
                </select>
              </Field>
              {exam && (
                <div className="exam-mini">
                  <span>{exam.subjectName}</span>
                  <span>{formatDate(exam.date)}</span>
                  <span>
                    {exam.session} · {formatTime(exam.startTime)}–{formatTime(exam.endTime)}
                  </span>
                </div>
              )}
            </div>
            <div className="alloc-col">
              <span className="field-label">Participating Classes &amp; Sections</span>
              <div className="check-list">
                {availableGroups.length === 0 && <p className="muted small">This examination has no participating classes.</p>}
                {availableGroups.map((g) => (
                  <label key={g} className={`check-chip ${groupSel.has(g) ? 'on' : ''}`}>
                    <input type="checkbox" checked={groupSel.has(g)} onChange={() => toggle(groupSel, setGroupSel, g)} />
                    <span>{groupLabel(g)}</span>
                    <b className={groupCounts[g] ? '' : 'zero'}>{groupCounts[g] || 0}</b>
                  </label>
                ))}
              </div>
            </div>
            <div className="alloc-col">
              <span className="field-label">Examination Rooms</span>
              <div className="check-list">
                {data.rooms.map((r) => (
                  <label key={r.id} className={`check-chip ${roomSel.has(r.id) ? 'on' : ''}`}>
                    <input type="checkbox" checked={roomSel.has(r.id)} onChange={() => toggle(roomSel, setRoomSel, r.id)} />
                    <span>Room {r.roomNo}</span>
                    <b>{roomCapacity(r).capacity}</b>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <div className="alloc-bar">
            <div className="alloc-figures">
              <span>
                Eligible students <strong>{eligible}</strong>
              </span>
              <span>
                Selected capacity <strong className={eligible > selectedCapacity ? 'text-red' : 'text-green'}>{selectedCapacity}</strong>
              </span>
            </div>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => (alloc ? setConfirmRegen(true) : generate())} disabled={busy}>
              <FiPlay /> {busy ? 'Working…' : 'Generate Seat Allocation'}
            </button>
          </div>
          {eligible > selectedCapacity && (
            <Alert type="warning">
              Capacity is short by <strong>{eligible - selectedCapacity}</strong> seat(s). Those students will be listed as unallocated.
            </Alert>
          )}
          {availableGroups.some((g) => !groupCounts[g]) && (
            <Alert type="info">Some configured classes have no matching student records (shown with 0). Add students with the same class name and section.</Alert>
          )}
        </Card>
      </div>

      {!alloc && (
        <Card>
          <EmptyState title="No seating arrangement yet" text="Choose your options above and click Generate Seat Allocation." />
        </Card>
      )}

      {alloc && room && (
        <>
          <div className="alloc-summary no-print">
            <div className="alloc-summary-main">
              <h2>{alloc.exam.name}</h2>
              <p>
                {alloc.exam.subjectName} ({alloc.exam.subjectCode}) · {formatDate(alloc.exam.date)} · {alloc.exam.session} · {formatTime(alloc.exam.startTime)} –{' '}
                {formatTime(alloc.exam.endTime)}
              </p>
              <p className="small">
                Generated {formatDateTime(alloc.generatedAt).date} {formatDateTime(alloc.generatedAt).time}
                {alloc.editedAt && ` · edited ${formatDateTime(alloc.editedAt).time}`}
              </p>
            </div>
            <div className="alloc-kpis">
              <div>
                <span>Status</span>
                {alloc.published ? <strong className="text-green">Published</strong> : <strong className="text-orange">Draft</strong>}
              </div>
              <div>
                <span>Allocated</span>
                <strong>{totalAllocated}</strong>
              </div>
              <div>
                <span>Unallocated</span>
                <strong className={unseated.length ? 'text-red' : ''}>{unseated.length}</strong>
              </div>
              <div>
                <span>Same-class neighbours</span>
                <strong className={conflicts ? 'text-orange' : 'text-green'}>{conflicts}</strong>
              </div>
            </div>
          </div>

          {staleRooms && (
            <Alert type="warning">Room configuration has changed since this allocation was generated. Regenerate to apply the new room layout.</Alert>
          )}

          <div className="alloc-toolbar no-print">
            <div className="btn-row">
              <button type="button" className={`btn ${mode === 'edit' ? 'btn-primary' : 'btn-light'}`} onClick={() => { setMode(mode === 'edit' ? null : 'edit'); setSelected(null); }}>
                <FiEdit3 /> Edit Seating
              </button>
              <button type="button" className={`btn ${mode === 'swap' ? 'btn-primary' : 'btn-light'}`} onClick={() => { setMode(mode === 'swap' ? null : 'swap'); setSelected(null); }}>
                <FiRepeat /> Swap Seats
              </button>
              <button type="button" className="btn btn-light" onClick={() => setConfirmRegen(true)}>
                <FiRefreshCw /> Regenerate
              </button>
              {alloc.published ? (
                <button type="button" className="btn btn-orange" onClick={() => publish(false)} disabled={busy}>
                  <FiXCircle /> Unpublish
                </button>
              ) : (
                <button type="button" className="btn btn-green" onClick={() => publish(true)} disabled={busy}>
                  <FiSend /> Publish Allocation
                </button>
              )}
            </div>
            <div className="btn-row">
              <button type="button" className="btn btn-light" onClick={() => window.print()}>
                <FiPrinter /> Print
              </button>
              <button
                type="button"
                className="btn btn-red"
                onClick={() => exportSeatingPDF({ allocation: alloc, studentsById, college: data.college, filename: `Seating_${alloc.exam.subjectCode || 'Exam'}.pdf` })}
              >
                <FiFileText /> PDF
              </button>
              <button type="button" className="btn btn-green-outline" onClick={downloadExcel}>
                <FiDownload /> Excel
              </button>
              <button type="button" className="btn btn-light danger-text" onClick={() => setConfirmClear(true)}>
                Clear
              </button>
            </div>
          </div>

          {mode && (
            <div className="mode-hint no-print">
              {mode === 'swap'
                ? selected == null
                  ? 'Swap mode: click an occupied seat, then click another seat to swap the students (or an empty seat to move the student).'
                  : `Seat ${seatLabel(room.roomNo, selected)} selected – now click the seat to swap with. Click it again to cancel.`
                : 'Edit mode: click any seat to remove the student or assign an unallocated student.'}
            </div>
          )}

          <div className="room-tabs no-print" role="tablist">
            {alloc.rooms.map((r, i) => {
              const occ = r.seats.filter((s) => s.studentId).length;
              return (
                <button key={r.roomId} type="button" role="tab" aria-selected={i === rIdx} className={i === rIdx ? 'active' : ''} onClick={() => { setRoomIdx(i); setSelected(null); }}>
                  Room {r.roomNo}
                  <small>
                    {occ}/{r.capacity}
                  </small>
                </button>
              );
            })}
          </div>

          <section className="card seating-card no-print">
            <div className="room-info">
              <div>
                <span>Room Number</span>
                <strong>{room.roomNo}</strong>
              </div>
              <div>
                <span>Total Capacity</span>
                <strong>{room.capacity}</strong>
              </div>
              <div>
                <span>Allocated Students</span>
                <strong className="text-blue">{room.seats.filter((s) => s.studentId).length}</strong>
              </div>
              <div>
                <span>Empty Seats</span>
                <strong className="text-orange">{room.seats.filter((s) => !s.studentId).length}</strong>
              </div>
              <div>
                <span>Layout</span>
                <strong>
                  {room.rows} × {room.cols} · {room.perBench}/bench
                </strong>
              </div>
            </div>
            <ColorLegend groups={groupsInAlloc} counts={roomCounts(room)} />
            <SeatingGrid
              room={room}
              studentsById={studentsById}
              groups={groupsInAlloc}
              onSeatClick={mode ? onSeatClick : undefined}
              selectedSeatNo={selected}
              mode={mode}
            />
          </section>

          {unseated.length > 0 && (
            <Card title={`Unallocated Students (${unseated.length})`} icon={FiUserX} className="no-print">
              <Alert type="danger">
                These students could not be seated because the selected rooms do not have enough capacity. Add rooms and regenerate, or use Edit Seating to assign
                them to empty seats.
              </Alert>
              <div className="unalloc-grid">
                {unseated.map((s) => (
                  <div key={s.id} className="unalloc-item">
                    <strong>{s.name}</strong>
                    <span>
                      {s.regNo} · {s.className} {s.section}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Print-only: every room, full detail */}
          <div className="print-only">
            {alloc.rooms.map((r) => {
              const occ = r.seats.filter((s) => s.studentId).length;
              return (
                <div key={r.roomId} className="print-room">
                  <div className="print-head">
                    <h2>{data.college?.name || 'Examination Student Seat Allocation System'}</h2>
                    <p>
                      {alloc.exam.name} · {alloc.exam.subjectName} ({alloc.exam.subjectCode})
                    </p>
                    <p>
                      {formatDate(alloc.exam.date)} · {alloc.exam.session} · {formatTime(alloc.exam.startTime)} – {formatTime(alloc.exam.endTime)}
                    </p>
                    <p>
                      <strong>Room {r.roomNo}</strong> · Capacity {r.capacity} · Allocated {occ} · Empty {r.capacity - occ}
                    </p>
                  </div>
                  <ColorLegend groups={groupsInAlloc} />
                  <SeatingGrid room={r} studentsById={studentsById} groups={groupsInAlloc} />
                </div>
              );
            })}
          </div>
        </>
      )}

      <Modal
        open={!!editSeat}
        title={editSeat ? `Edit Seat ${seatLabel(room?.roomNo, editSeat.seatNo)}` : ''}
        onClose={() => setEditSeat(null)}
        footer={
          <>
            <button type="button" className="btn btn-light" onClick={() => setEditSeat(null)}>
              Cancel
            </button>
            {editSeat?.studentId && (
              <button type="button" className="btn btn-danger" onClick={() => applyEdit('remove')}>
                Remove from Seat
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => applyEdit('assign')} disabled={!unseated.length || busy}>
              {editSeat?.studentId ? 'Replace Student' : 'Assign Student'}
            </button>
          </>
        }
      >
        {editSeat && (
          <>
            <p className="muted">
              Row {editSeat.row} · Column {editSeat.col} · Bench {editSeat.bench}
            </p>
            {editSeat.studentId && studentsById[editSeat.studentId] ? (
              <div className="current-occupant">
                <span>Currently seated</span>
                <strong>{studentsById[editSeat.studentId].name}</strong>
                <span>
                  {studentsById[editSeat.studentId].regNo} · {studentsById[editSeat.studentId].className} {studentsById[editSeat.studentId].section}
                </span>
              </div>
            ) : (
              <Alert type="info">This seat is empty.</Alert>
            )}
            <Field label={editSeat.studentId ? 'Replace with an unallocated student' : 'Assign an unallocated student'}>
              <select value={editChoice} onChange={(e) => setEditChoice(e.target.value)} disabled={!unseated.length}>
                <option value="">{unseated.length ? 'Select student…' : 'No unallocated students'}</option>
                {unseated.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.regNo} – {s.name} ({s.className} {s.section})
                  </option>
                ))}
              </select>
            </Field>
            <p className="table-note">Tip: to move a seated student to another seat, use Swap Seats mode.</p>
          </>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmRegen}
        title="Regenerate allocation?"
        message="This replaces the current seating arrangement, including any manual edits and swaps. The allocation will need to be published again."
        confirmText="Regenerate"
        danger={false}
        onConfirm={generate}
        onClose={() => setConfirmRegen(false)}
      />
      <ConfirmDialog
        open={confirmClear}
        title="Clear allocation?"
        message="This removes the current seating arrangement. Students will no longer see their seats."
        confirmText="Clear Allocation"
        onConfirm={async () => {
          const res = await clearAllocation();
          toast(res.ok ? 'Allocation cleared.' : res.error, res.ok ? 'info' : 'error');
        }}
        onClose={() => setConfirmClear(false)}
      />
    </>
  );
}

export const AllocationStatus = ({ alloc }) =>
  !alloc ? (
    <span className="status status-grey">Not generated</span>
  ) : alloc.published ? (
    <span className="status status-green">
      <FiCheckCircle /> Published
    </span>
  ) : (
    <span className="status status-orange">
      <FiAlertTriangle /> Draft
    </span>
  );
