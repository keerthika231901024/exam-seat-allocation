import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatDate, formatTime, seatLabel } from './helpers.js';

const NAVY = [11, 42, 107];
const APP_TITLE = 'Examination Student Seat Allocation System';

function header(doc, title, lines = [], college) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, w, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(college?.name ? college.name : APP_TITLE, 10, 10);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(college?.name ? APP_TITLE : 'Seating Report', 10, 16);
  doc.setTextColor(20, 30, 60);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, 10, 31);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  lines.forEach((l, i) => doc.text(l, 10, 37 + i * 5));
  return 37 + lines.length * 5;
}

function footer(doc) {
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Generated ${new Date().toLocaleString()}  |  Page ${i} of ${pages}`, w / 2, h - 6, { align: 'center' });
  }
}

export const examLines = (exam) =>
  exam
    ? [
        `Examination: ${exam.name}   |   Subject: ${exam.subjectName || '—'} (${exam.subjectCode || '—'})`,
        `Date: ${formatDate(exam.date)}   |   Session: ${exam.session}   |   Time: ${formatTime(exam.startTime)} – ${formatTime(exam.endTime)}`,
      ]
    : [];

/** Tabular PDF: sections = [{ heading, columns, rows }] */
export function exportTablePDF({ title, lines, sections, filename, college, landscape }) {
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  let y = header(doc, title, lines, college) + 2;
  sections.forEach((sec, i) => {
    if (sec.heading) {
      if (y > doc.internal.pageSize.getHeight() - 30) {
        doc.addPage();
        y = 15;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(...NAVY);
      doc.text(sec.heading, 10, y + 4);
      y += 7;
    }
    autoTable(doc, {
      startY: y,
      head: [sec.columns],
      body: sec.rows.length ? sec.rows : [[{ content: 'No records', colSpan: sec.columns.length, styles: { halign: 'center' } }]],
      margin: { left: 10, right: 10 },
      styles: { fontSize: 8.5, cellPadding: 1.8 },
      headStyles: { fillColor: NAVY, textColor: 255 },
      alternateRowStyles: { fillColor: [240, 245, 255] },
    });
    y = doc.lastAutoTable.finalY + (i < sections.length - 1 ? 8 : 0);
  });
  footer(doc);
  doc.save(filename);
}

/** Visual seating-grid PDF: one landscape page per room. */
export function exportSeatingPDF({ allocation, studentsById, college, filename, roomIds }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const exam = allocation.exam;
  const rooms = allocation.rooms.filter((r) => !roomIds || roomIds.includes(r.roomId));
  rooms.forEach((room, idx) => {
    if (idx > 0) doc.addPage();
    const occupied = room.seats.filter((s) => s.studentId).length;
    const y = header(doc, `Room ${room.roomNo} – Seating Arrangement`, [
      ...examLines(exam),
      `Total capacity: ${room.capacity}   |   Allocated: ${occupied}   |   Empty seats: ${room.capacity - occupied}`,
    ], college);
    const w = doc.internal.pageSize.getWidth();
    doc.setFillColor(30, 58, 46);
    doc.roundedRect(w / 2 - 45, y + 1, 90, 7, 1.5, 1.5, 'F');
    doc.setTextColor(255);
    doc.setFontSize(8.5);
    doc.text('BLACKBOARD / FRONT OF ROOM', w / 2, y + 5.8, { align: 'center' });

    const totalCols = room.cols * room.perBench;
    const body = [];
    for (let r = 1; r <= room.rows; r += 1) {
      const row = [`Row ${r}`];
      for (let c = 1; c <= totalCols; c += 1) {
        const seat = room.seats.find((s) => s.row === r && s.col === c);
        if (!seat) row.push('—');
        else if (!seat.studentId || !studentsById[seat.studentId]) row.push(`${seatLabel(room.roomNo, seat.seatNo)}\n(empty)`);
        else {
          const st = studentsById[seat.studentId];
          row.push(`${seatLabel(room.roomNo, seat.seatNo)}\n${st.name}\n${st.regNo}\n${st.className} ${st.section}`);
        }
      }
      body.push(row);
    }
    const head = ['Row'];
    for (let b = 1; b <= room.cols; b += 1) for (let p = 1; p <= room.perBench; p += 1) head.push(room.perBench > 1 ? `Bench ${b} · ${p}` : `Bench ${b}`);
    autoTable(doc, {
      startY: y + 11,
      head: [head],
      body,
      margin: { left: 8, right: 8 },
      styles: { fontSize: totalCols > 8 ? 6 : 7.5, cellPadding: 1.4, halign: 'center', valign: 'middle', lineWidth: 0.2, lineColor: [190, 200, 220] },
      headStyles: { fillColor: NAVY, textColor: 255 },
      columnStyles: { 0: { fontStyle: 'bold', fillColor: [232, 239, 255], cellWidth: 14 } },
    });
  });
  footer(doc);
  doc.save(filename);
}

/** Personal seat slip for a student. */
export function exportSeatSlip({ student, seat, room, exam, college }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'landscape' });
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, w, 20, 'F');
  doc.setTextColor(255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(college?.name || APP_TITLE, w / 2, 9, { align: 'center' });
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('EXAMINATION SEAT SLIP', w / 2, 15, { align: 'center' });

  doc.setTextColor(20, 30, 60);
  const rows = [
    ['Student Name', student.name],
    ['Register Number', student.regNo],
    ['Department', student.department],
    ['Class / Section', `${student.className} / ${student.section}`],
    ['Examination', exam.name],
    ['Subject', `${exam.subjectName || '—'} (${exam.subjectCode || '—'})`],
    ['Date & Session', `${formatDate(exam.date)} – ${exam.session}`],
    ['Time', `${formatTime(exam.startTime)} – ${formatTime(exam.endTime)}`],
  ];
  autoTable(doc, {
    startY: 25,
    body: rows,
    margin: { left: 10, right: 85 },
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 1.4 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 36, textColor: [70, 85, 120] } },
  });

  const bx = w - 78;
  doc.setFillColor(232, 239, 255);
  doc.roundedRect(bx, 26, 68, 34, 3, 3, 'F');
  doc.setFontSize(9);
  doc.setTextColor(70, 85, 120);
  doc.text('ROOM', bx + 17, 33, { align: 'center' });
  doc.text('SEAT', bx + 51, 33, { align: 'center' });
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...NAVY);
  doc.text(String(room.roomNo), bx + 17, 46, { align: 'center' });
  doc.text(String(seat.seatNo).padStart(2, '0'), bx + 51, 46, { align: 'center' });
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Row ${seat.row}  ·  Column ${seat.col}  ·  Bench ${seat.bench}`, bx + 34, 55, { align: 'center' });

  doc.setFontSize(7.5);
  doc.setTextColor(120);
  doc.text('Carry this slip and your college ID card. Reach the examination hall 15 minutes early.', 10, 98);
  doc.text('Demonstration document – frontend-only system.', 10, 102);
  doc.save(`Seat_Slip_${student.regNo}.pdf`);
}

/** Excel workbook: sheets = [{ name, columns, rows }] */
export function exportExcel({ sheets, filename }) {
  const wb = XLSX.utils.book_new();
  const used = new Set();
  sheets.forEach((sh) => {
    let name = String(sh.name || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'Sheet';
    let n = 2;
    while (used.has(name)) name = `${name.slice(0, 25)} ${n++}`;
    used.add(name);
    const ws = XLSX.utils.aoa_to_sheet([...(sh.preface || []), sh.columns, ...sh.rows]);
    ws['!cols'] = sh.columns.map((c, i) => ({
      wch: Math.min(40, Math.max(String(c).length, ...sh.rows.map((r) => String(r[i] ?? '').length)) + 2),
    }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  });
  XLSX.writeFile(wb, filename);
}

const HEADER_MAP = {
  name: ['name', 'student name', 'studentname', 'full name'],
  regNo: ['register number', 'register no', 'reg no', 'regno', 'registration number', 'usn', 'roll number', 'roll no', 'register_number', 'reg_no'],
  department: ['department', 'dept'],
  className: ['class', 'class name', 'classname', 'course', 'class_name'],
  year: ['year'],
  semester: ['semester', 'sem'],
  section: ['section', 'sec'],
  email: ['email', 'email address', 'email id', 'e-mail', 'mail', 'gmail', 'student email'],
  password: ['password', 'login password', 'temporary password', 'temp password', 'initial password'],
};

/** Parse an uploaded .xlsx / .xls / .csv file into student rows. */
export async function parseStudentFile(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false });
  return json.map((row) => {
    const out = {};
    const keys = Object.keys(row);
    Object.entries(HEADER_MAP).forEach(([field, aliases]) => {
      const k = keys.find((h) => aliases.includes(h.trim().toLowerCase()));
      out[field] = k ? String(row[k]).trim() : '';
    });
    return out;
  });
}

const FACULTY_HEADER_MAP = {
  name: ['name', 'faculty name', 'facultyname', 'staff name', 'full name'],
  facultyId: ['faculty id', 'facultyid', 'faculty code', 'staff id', 'employee id', 'emp id', 'id', 'faculty_id'],
  department: ['department', 'dept'],
  email: ['email', 'email address', 'email id', 'e-mail', 'mail', 'gmail'],
  assignedClass: ['assigned class', 'class', 'class name', 'assigned_class'],
  assignedSection: ['assigned section', 'section', 'sec', 'assigned_section'],
  password: ['password', 'login password', 'temporary password', 'temp password', 'initial password'],
};

/** Parse an uploaded .xlsx / .xls / .csv file into faculty rows. */
export async function parseFacultyFile(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false });
  return json.map((row) => {
    const out = {};
    const keys = Object.keys(row);
    Object.entries(FACULTY_HEADER_MAP).forEach(([field, aliases]) => {
      const k = keys.find((h) => aliases.includes(h.trim().toLowerCase()));
      out[field] = k ? String(row[k]).trim() : '';
    });
    return out;
  });
}

export function downloadFacultyTemplate() {
  exportExcel({
    filename: 'faculty_upload_template.xlsx',
    sheets: [
      {
        name: 'Faculty',
        columns: ['Faculty Name', 'Faculty ID', 'Department', 'Email', 'Assigned Class', 'Assigned Section', 'Password'],
        rows: [],
      },
    ],
  });
}

export function downloadStudentTemplate() {
  exportExcel({
    filename: 'student_upload_template.xlsx',
    sheets: [
      {
        name: 'Students',
        columns: ['Student Name', 'Register Number', 'Department', 'Class', 'Year', 'Semester', 'Section', 'Email', 'Password'],
        rows: [],
      },
    ],
  });
}
