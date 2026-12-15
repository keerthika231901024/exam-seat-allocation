import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiFileText, FiPrinter, FiDownload, FiSearch, FiFilter, FiUsers, FiUserX, FiGrid, FiLayers } from 'react-icons/fi';
import { useApp } from '../../store/AppContext.jsx';
import { Card, EmptyState, PageHeader, StatCard } from '../../components/UI.jsx';
import { examLines, exportExcel, exportTablePDF } from '../../utils/exporters.js';
import { formatDate, formatTime, groupLabel, seatLabel, studentGroupKey } from '../../utils/helpers.js';

const TABS = [
  { id: 'complete', label: 'Complete Arrangement' },
  { id: 'room', label: 'Room-wise' },
  { id: 'class', label: 'Class-wise' },
  { id: 'section', label: 'Section-wise' },
  { id: 'allocated', label: 'Allocated Students' },
  { id: 'unallocated', label: 'Unallocated Students' },
];

const SEAT_COLS = ['Room', 'Seat No', 'Row', 'Column', 'Register No', 'Student Name', 'Class', 'Section', 'Department'];
const seatRow = (r) => [r.roomNo, r.seat, r.row, r.col, r.regNo, r.name, r.className, r.section, r.department];
const STU_COLS = ['Register No', 'Student Name', 'Class', 'Section', 'Department', 'Room', 'Seat No'];
const stuRow = (r) => [r.regNo, r.name, r.className, r.section, r.department, r.roomNo || '—', r.seat || '—'];

export default function SeatingReports({ role }) {
  const { data } = useApp();
  const alloc = data.allocation;
  const base = role === 'admin' ? '/admin' : '/faculty';
  const [tab, setTab] = useState('complete');
  const [q, setQ] = useState('');
  const [roomF, setRoomF] = useState('');
  const [classF, setClassF] = useState('');
  const [secF, setSecF] = useState('');

  const studentsById = useMemo(() => Object.fromEntries(data.students.map((s) => [s.id, s])), [data.students]);

  const seated = useMemo(() => {
    if (!alloc) return [];
    const out = [];
    alloc.rooms.forEach((room) =>
      room.seats.forEach((s) => {
        const st = studentsById[s.studentId];
        if (!st) return;
        out.push({
          key: `${room.roomId}-${s.seatNo}`,
          roomNo: room.roomNo,
          seat: seatLabel(room.roomNo, s.seatNo),
          seatNo: s.seatNo,
          row: s.row,
          col: s.col,
          regNo: st.regNo,
          name: st.name,
          className: st.className,
          section: st.section,
          department: st.department,
          group: studentGroupKey(st),
        });
      }),
    );
    return out;
  }, [alloc, studentsById]);

  const unseated = useMemo(() => {
    if (!alloc) return [];
    const ids = new Set(seated.map((r) => r.regNo));
    const groups = new Set(alloc.selectedGroups);
    return data.students
      .filter((s) => groups.has(studentGroupKey(s)) && !ids.has(s.regNo))
      .map((s) => ({ key: s.id, ...s, group: studentGroupKey(s) }))
      .sort((a, b) => a.regNo.localeCompare(b.regNo, undefined, { numeric: true }));
  }, [alloc, seated, data.students]);

  const rooms = alloc ? alloc.rooms.map((r) => r.roomNo) : [];
  const classes = [...new Set([...seated, ...unseated].map((r) => r.className))].sort();
  const sections = [...new Set([...seated, ...unseated].filter((r) => !classF || r.className === classF).map((r) => r.section))].sort();

  const filter = (list, useRoom = true) => {
    const s = q.trim().toLowerCase();
    return list.filter(
      (r) =>
        (!useRoom || !roomF || r.roomNo === roomF) &&
        (!classF || r.className === classF) &&
        (!secF || r.section === secF) &&
        (!s || [r.name, r.regNo, r.seat, r.roomNo, r.className].some((v) => String(v ?? '').toLowerCase().includes(s))),
    );
  };

  const sections_ = useMemo(() => {
    const fs = filter(seated);
    const groupBy = (list, fn, label) => {
      const m = new Map();
      list.forEach((r) => {
        const k = fn(r);
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(r);
      });
      return [...m.entries()].sort(([a], [b]) => String(a).localeCompare(String(b), undefined, { numeric: true })).map(([k, rows]) => ({ heading: label(k, rows), rows }));
    };
    switch (tab) {
      case 'room':
        return { columns: SEAT_COLS, map: seatRow, groups: groupBy(fs, (r) => r.roomNo, (k, rows) => `Room ${k} — ${rows.length} student(s)`) };
      case 'class':
        return {
          columns: SEAT_COLS,
          map: seatRow,
          groups: groupBy([...fs].sort((a, b) => a.regNo.localeCompare(b.regNo, undefined, { numeric: true })), (r) => r.className, (k, rows) => `Class ${k} — ${rows.length} student(s)`),
        };
      case 'section':
        return {
          columns: SEAT_COLS,
          map: seatRow,
          groups: groupBy([...fs].sort((a, b) => a.regNo.localeCompare(b.regNo, undefined, { numeric: true })), (r) => r.group, (k, rows) => `${groupLabel(k)} — ${rows.length} student(s)`),
        };
      case 'allocated':
        return { columns: STU_COLS, map: stuRow, groups: [{ heading: null, rows: [...fs].sort((a, b) => a.regNo.localeCompare(b.regNo, undefined, { numeric: true })) }] };
      case 'unallocated':
        return { columns: STU_COLS, map: stuRow, groups: [{ heading: null, rows: filter(unseated, false) }] };
      default:
        return { columns: SEAT_COLS, map: seatRow, groups: [{ heading: null, rows: fs }] };
    }
  }, [tab, seated, unseated, q, roomF, classF, secF]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = sections_.groups.reduce((a, g) => a + g.rows.length, 0);
  const tabLabel = TABS.find((t) => t.id === tab).label;

  const toPDF = () =>
    exportTablePDF({
      title: `${tabLabel} Report`,
      lines: [...examLines(alloc.exam), `Records: ${total}${alloc.published ? '' : '   |   DRAFT – not yet published'}`],
      sections: sections_.groups.map((g) => ({ heading: g.heading, columns: sections_.columns, rows: g.rows.map(sections_.map) })),
      filename: `${tabLabel.replace(/\W+/g, '_')}_Report.pdf`,
      college: data.college,
      landscape: true,
    });

  const toExcel = () =>
    exportExcel({
      filename: `${tabLabel.replace(/\W+/g, '_')}_Report.xlsx`,
      sheets:
        sections_.groups.length > 1
          ? sections_.groups.map((g) => ({ name: g.heading.split(' — ')[0], columns: sections_.columns, rows: g.rows.map(sections_.map), preface: [[g.heading], []] }))
          : [{ name: tabLabel, columns: sections_.columns, rows: sections_.groups[0].rows.map(sections_.map), preface: [[alloc.exam.name], ...examLines(alloc.exam).map((l) => [l]), []] }],
    });

  if (!alloc) {
    return (
      <>
        <PageHeader icon={FiFileText} title="Seating Reports" subtitle="Room-wise, class-wise and section-wise seating reports." />
        <Card>
          <EmptyState
            title="No allocation generated"
            text="Reports become available once a seating arrangement has been generated."
            action={
              <Link to={`${base}/allocation`} className="btn btn-primary">
                Go to Seat Allocation
              </Link>
            }
          />
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        icon={FiFileText}
        title="Seating Reports"
        subtitle={`${alloc.exam.name} · ${formatDate(alloc.exam.date)} · ${alloc.exam.session} (${formatTime(alloc.exam.startTime)} – ${formatTime(alloc.exam.endTime)})`}
        actions={
          <div className="btn-row no-print">
            <button type="button" className="btn btn-light" onClick={() => window.print()}>
              <FiPrinter /> Print
            </button>
            <button type="button" className="btn btn-red" onClick={toPDF}>
              <FiFileText /> PDF
            </button>
            <button type="button" className="btn btn-green-outline" onClick={toExcel}>
              <FiDownload /> Excel
            </button>
          </div>
        }
      />

      <div className="stats-grid four no-print">
        <StatCard icon={FiUsers} label="Allocated Students" value={seated.length} color="blue" />
        <StatCard icon={FiUserX} label="Unallocated Students" value={unseated.length} color="red" />
        <StatCard icon={FiGrid} label="Rooms Used" value={alloc.rooms.filter((r) => r.seats.some((s) => s.studentId)).length} color="green" />
        <StatCard icon={FiLayers} label="Classes / Sections" value={new Set(seated.map((r) => r.group)).size} color="purple" />
      </div>

      <div className="report-tabs no-print" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <Card className="report-card">
        <div className="toolbar no-print">
          <div className="search grow">
            <FiSearch />
            <input placeholder="Search name, register number, seat…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {tab !== 'unallocated' && (
            <div className="select-icon">
              <FiFilter />
              <select value={roomF} onChange={(e) => setRoomF(e.target.value)} aria-label="Filter by room">
                <option value="">All Rooms</option>
                {rooms.map((r) => (
                  <option key={r} value={r}>
                    Room {r}
                  </option>
                ))}
              </select>
            </div>
          )}
          <select value={classF} onChange={(e) => { setClassF(e.target.value); setSecF(''); }} aria-label="Filter by class">
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select value={secF} onChange={(e) => setSecF(e.target.value)} aria-label="Filter by section">
            <option value="">All Sections</option>
            {sections.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="print-head print-only-block">
          <h2>{data.college?.name || 'Examination Student Seat Allocation System'}</h2>
          <p>
            {tabLabel} Report · {alloc.exam.name} · {alloc.exam.subjectName} ({alloc.exam.subjectCode})
          </p>
          <p>
            {formatDate(alloc.exam.date)} · {alloc.exam.session} · {formatTime(alloc.exam.startTime)} – {formatTime(alloc.exam.endTime)}
          </p>
        </div>

        <p className="report-count">
          {total} record(s) {!alloc.published && <span className="status status-orange">Draft – not published</span>}
        </p>

        {sections_.groups.map((g, gi) => (
          <div key={g.heading || gi} className="report-group">
            {g.heading && <h3 className="report-group-title">{g.heading}</h3>}
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    {sections_.columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.length === 0 && (
                    <tr>
                      <td colSpan={sections_.columns.length} className="center muted">
                        {tab === 'unallocated' ? 'Every eligible student has a seat.' : 'No records match the filters.'}
                      </td>
                    </tr>
                  )}
                  {g.rows.map((r) => (
                    <tr key={r.key}>
                      {sections_.map(r).map((v, i) => (
                        <td key={i}>{sections_.columns[i] === 'Seat No' && v !== '—' ? <span className="chip">{v}</span> : v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {sections_.groups.length === 0 && <p className="center muted">No records match the filters.</p>}
      </Card>
    </>
  );
}
