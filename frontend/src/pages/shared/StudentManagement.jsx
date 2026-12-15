import { useMemo, useRef, useState } from 'react';
import { FiPlus, FiEdit2, FiTrash2, FiSearch, FiSave, FiUpload, FiDownload, FiFilter, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { FaUserGraduate } from 'react-icons/fa';
import { useApp } from '../../store/AppContext.jsx';
import { Alert, Card, ConfirmDialog, Field, Modal, PageHeader } from '../../components/UI.jsx';
import { AccountStatus, CredentialsDialog, LoginPasswordField, passwordProblem } from '../../components/LoginAccess.jsx';
import { downloadStudentTemplate, exportExcel, parseStudentFile } from '../../utils/exporters.js';
import { norm } from '../../utils/helpers.js';

const EMPTY = { name: '', regNo: '', email: '', department: '', className: '', year: '', semester: '', section: '', password: '' };
const PAGE = 12;

export default function StudentManagement() {
  const { data, saveStudent, deleteStudent, importStudents, toast } = useApp();
  const [q, setQ] = useState('');
  const [cls, setCls] = useState('');
  const [sec, setSec] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [toDelete, setToDelete] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [creds, setCreds] = useState(null);
  const fileRef = useRef(null);

  const classes = useMemo(() => [...new Set(data.students.map((s) => s.className))].sort(), [data.students]);
  const sections = useMemo(
    () => [...new Set(data.students.filter((s) => !cls || s.className === cls).map((s) => s.section))].sort(),
    [data.students, cls],
  );

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.students
      .filter((x) => (!cls || x.className === cls) && (!sec || x.section === sec))
      .filter((x) => !s || [x.name, x.regNo, x.department, x.className, x.email].some((v) => String(v).toLowerCase().includes(s)))
      .sort((a, b) => a.regNo.localeCompare(b.regNo, undefined, { numeric: true }));
  }, [data.students, q, cls, sec]);

  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const cur = Math.min(page, pages);
  const rows = list.slice((cur - 1) * PAGE, cur * PAGE);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (!form.name.trim()) er.name = 'Student name is required.';
    if (!form.regNo.trim()) er.regNo = 'Register number is required.';
    else if (!/^[A-Za-z0-9-_/]{3,20}$/.test(form.regNo.trim())) er.regNo = 'Use 3–20 letters or digits.';
    else if (data.students.some((x) => norm(x.regNo) === norm(form.regNo) && x.id !== form.id)) er.regNo = 'This register number already exists.';
    ['department', 'className', 'year', 'semester', 'section'].forEach((k) => {
      if (!String(form[k]).trim()) er[k] = 'Required.';
    });
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) er.email = 'Enter a valid email address.';
    else if (form.email && data.students.some((x) => x.email && x.email.toLowerCase() === form.email.trim().toLowerCase() && x.id !== form.id)) er.email = 'This email is already used by another student.';
    const pw = passwordProblem(form.password || '');
    if (pw) er.password = pw;
    else if (form.password && !form.email?.trim()) er.email = 'An email is needed to create a login.';
    setErrors(er);
    if (Object.keys(er).length) return;
    const { account, ...rest } = form; // eslint-disable-line no-unused-vars
    const clean = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
    clean.section = clean.section.toUpperCase();
    setBusy(true);
    const res = await saveStudent(clean);
    setBusy(false);
    if (!res.ok) {
      setErrors(Object.keys(res.fields || {}).length ? res.fields : { regNo: res.error });
      return toast(res.error, 'error');
    }
    toast(form.id ? 'Student details updated.' : 'Student added successfully.');
    if (clean.password) setCreds({ role: 'student', name: clean.name, email: clean.email, password: clean.password });
    setForm(null);
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.(csv|xlsx|xls)$/i.test(file.name)) return toast('Please choose a .csv, .xlsx or .xls file.', 'error');
    try {
      const parsed = await parseStudentFile(file);
      if (!parsed.length) return toast('The file contains no rows.', 'error');
      setBusy(true);
      const res = await importStudents(parsed.map((r) => ({ ...r, section: r.section.toUpperCase() })));
      setBusy(false);
      if (!res.ok) return toast(res.error, 'error');
      setImportResult({ file: file.name, total: parsed.length, added: res.added, skipped: res.skipped });
    } catch {
      setBusy(false);
      toast('Could not read the file. Check that it is a valid CSV or Excel file.', 'error');
    }
  };

  const exportList = () =>
    exportExcel({
      filename: 'student_list.xlsx',
      sheets: [
        {
          name: 'Students',
          columns: ['Register Number', 'Student Name', 'Department', 'Class', 'Year', 'Semester', 'Section', 'Email'],
          rows: list.map((s) => [s.regNo, s.name, s.department, s.className, s.year, s.semester, s.section, s.email || '']),
        },
      ],
    });

  return (
    <>
      <PageHeader
        icon={FaUserGraduate}
        title="Student Management"
        subtitle="Add, edit, search and import the students who will write the examination."
        actions={
          <>
            <button type="button" className="btn btn-light" onClick={downloadStudentTemplate}>
              <FiDownload /> Template
            </button>
            <button type="button" className="btn btn-green" onClick={() => fileRef.current?.click()} disabled={busy}>
              <FiUpload /> Upload Excel / CSV
            </button>
            <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" hidden onChange={onFile} />
            <button type="button" className="btn btn-primary" onClick={() => { setErrors({}); setForm({ ...EMPTY, className: cls, section: sec }); }}>
              <FiPlus /> Add Student
            </button>
          </>
        }
      />

      <Card
        title={`Students (${list.length}${list.length !== data.students.length ? ` of ${data.students.length}` : ''})`}
        actions={
          <button type="button" className="btn btn-sm btn-light" onClick={exportList} disabled={!list.length}>
            <FiDownload /> Export
          </button>
        }
      >
        <div className="toolbar">
          <div className="search grow">
            <FiSearch />
            <input placeholder="Search by name, register number, department…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          </div>
          <div className="select-icon">
            <FiFilter />
            <select value={cls} onChange={(e) => { setCls(e.target.value); setSec(''); setPage(1); }} aria-label="Filter by class">
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <select value={sec} onChange={(e) => { setSec(e.target.value); setPage(1); }} aria-label="Filter by section">
            <option value="">All Sections</option>
            {sections.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Register No.</th>
                <th>Student Name</th>
                <th>Department</th>
                <th>Class</th>
                <th>Year</th>
                <th>Semester</th>
                <th>Section</th>
                <th>Login</th>
                <th className="right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan="9" className="center muted">
                    No students match the current search or filters.
                  </td>
                </tr>
              )}
              {rows.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className="chip">{s.regNo}</span>
                  </td>
                  <td>
                    <div className="person">
                      <span className="avatar-sm">{s.name.charAt(0)}</span>
                      {s.name}
                    </div>
                  </td>
                  <td>{s.department}</td>
                  <td>{s.className}</td>
                  <td>{s.year}</td>
                  <td>{s.semester}</td>
                  <td>{s.section}</td>
                  <td>
                    <AccountStatus account={s.account} />
                  </td>
                  <td className="right nowrap">
                    <button type="button" className="icon-btn edit" title="Edit" onClick={() => { setErrors({}); setForm({ ...s, password: '' }); }}>
                      <FiEdit2 />
                    </button>
                    <button type="button" className="icon-btn danger" title="Delete" onClick={() => setToDelete(s)}>
                      <FiTrash2 />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="pager">
            <span>
              Showing {(cur - 1) * PAGE + 1}–{Math.min(cur * PAGE, list.length)} of {list.length}
            </span>
            <div>
              <button type="button" className="icon-btn" disabled={cur === 1} onClick={() => setPage(cur - 1)} aria-label="Previous page">
                <FiChevronLeft />
              </button>
              <strong>
                {cur} / {pages}
              </strong>
              <button type="button" className="icon-btn" disabled={cur === pages} onClick={() => setPage(cur + 1)} aria-label="Next page">
                <FiChevronRight />
              </button>
            </div>
          </div>
        )}
      </Card>

      <Modal
        open={!!form}
        title={form?.id ? 'Edit Student' : 'Add Student'}
        onClose={() => setForm(null)}
        footer={
          <>
            <button type="button" className="btn btn-light" onClick={() => setForm(null)}>
              Cancel
            </button>
            <button type="submit" form="student-form" className="btn btn-primary" disabled={busy}>
              <FiSave /> {busy ? 'Saving…' : 'Save Student'}
            </button>
          </>
        }
      >
        {form && (
          <form id="student-form" onSubmit={submit} noValidate className="form-grid">
            <Field label="Student Name" required error={errors.name}>
              <input value={form.name} onChange={set('name')} maxLength={100} autoFocus />
            </Field>
            <Field label="Register Number" required error={errors.regNo}>
              <input value={form.regNo} onChange={set('regNo')} placeholder="e.g. BCA24C01" maxLength={20} />
            </Field>
            <Field label="Student Email" error={errors.email} hint="The student signs in with this email">
              <input type="email" value={form.email || ''} onChange={set('email')} placeholder="student@gmail.com" maxLength={254} />
            </Field>
            <LoginPasswordField value={form.password || ''} onChange={(v) => setForm((f) => ({ ...f, password: v }))} error={errors.password} hasLogin={form.account && form.account !== 'none'} />
            <Field label="Department" required error={errors.department}>
              <input value={form.department} onChange={set('department')} list="dept-list" />
            </Field>
            <Field label="Class Name" required error={errors.className}>
              <input value={form.className} onChange={set('className')} list="class-list" placeholder="e.g. BCA" />
            </Field>
            <Field label="Year" required error={errors.year}>
              <select value={form.year} onChange={set('year')}>
                <option value="">Select year</option>
                {['1', '2', '3', '4'].map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </Field>
            <Field label="Semester" required error={errors.semester}>
              <select value={form.semester} onChange={set('semester')}>
                <option value="">Select semester</option>
                {['1', '2', '3', '4', '5', '6', '7', '8'].map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </Field>
            <Field label="Section" required error={errors.section}>
              <input value={form.section} onChange={set('section')} placeholder="e.g. A" maxLength={5} />
            </Field>
            <datalist id="dept-list">
              {[...new Set(data.students.map((s) => s.department))].map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
            <datalist id="class-list">
              {classes.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </form>
        )}
      </Modal>

      <Modal open={!!importResult} title="Upload Summary" onClose={() => setImportResult(null)} footer={<button type="button" className="btn btn-primary" onClick={() => setImportResult(null)}>Done</button>}>
        {importResult && (
          <>
            <Alert type={importResult.added ? 'success' : 'warning'}>
              <strong>{importResult.file}</strong>: {importResult.added} of {importResult.total} rows imported.
            </Alert>
            {importResult.skipped.length > 0 && (
              <>
                <p className="muted">Skipped rows:</p>
                <div className="table-wrap small-table">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Register No.</th>
                        <th>Name</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importResult.skipped.map((s, i) => (
                        <tr key={i}>
                          <td>{s.regNo || '—'}</td>
                          <td>{s.name || '—'}</td>
                          <td className="text-red">{s.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <p className="table-note">
              Expected columns: Student Name, Register Number, Department, Class, Year, Semester, Section, Email and Password (both optional – fill them in to create the student's login; the student must change the password after the first login). Use the Template button for a ready-made file.
            </p>
          </>
        )}
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        message={toDelete && `Delete ${toDelete.name} (${toDelete.regNo})? Any allocated seat for this student will be released and their login account removed.`}
        onConfirm={async () => {
          const res = await deleteStudent(toDelete.id);
          toast(res.ok ? 'Student deleted.' : res.error, res.ok ? 'info' : 'error');
        }}
        onClose={() => setToDelete(null)}
      />
      <CredentialsDialog creds={creds} onClose={() => setCreds(null)} />
    </>
  );
}
