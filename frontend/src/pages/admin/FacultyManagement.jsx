import { useMemo, useState } from 'react';
import { FiPlus, FiEdit2, FiTrash2, FiSearch, FiSave } from 'react-icons/fi';
import { FaChalkboardTeacher } from 'react-icons/fa';
import { useApp } from '../../store/AppContext.jsx';
import { Card, ConfirmDialog, Field, Modal, PageHeader } from '../../components/UI.jsx';
import { AccountStatus, CredentialsDialog, LoginPasswordField, passwordProblem } from '../../components/LoginAccess.jsx';

const EMPTY = { name: '', facultyId: '', department: '', email: '', assignedClass: '', assignedSection: '', password: '' };

export default function FacultyManagement() {
  const { data, saveFaculty, deleteFaculty, toast } = useApp();
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [creds, setCreds] = useState(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.faculty.filter((f) => !s || [f.name, f.facultyId, f.department, f.email, f.assignedClass, f.assignedSection].some((v) => String(v).toLowerCase().includes(s)));
  }, [data.faculty, q]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (!form.name.trim()) er.name = 'Faculty name is required.';
    if (!form.facultyId.trim()) er.facultyId = 'Faculty ID is required.';
    else if (!/^[A-Za-z0-9-_/]{3,20}$/.test(form.facultyId.trim())) er.facultyId = 'Use 3–20 letters or digits.';
    if (!form.department.trim()) er.department = 'Department is required.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) er.email = 'Enter a valid email address.';
    const pw = passwordProblem(form.password || '');
    if (pw) er.password = pw;
    setErrors(er);
    if (Object.keys(er).length) return;
    const { account, ...rest } = form; // eslint-disable-line no-unused-vars
    const clean = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
    clean.facultyId = clean.facultyId.toUpperCase();
    setBusy(true);
    const res = await saveFaculty(clean);
    setBusy(false);
    if (!res.ok) {
      setErrors(Object.keys(res.fields || {}).length ? res.fields : { facultyId: res.error });
      return toast(res.error, 'error');
    }
    toast(form.id ? 'Faculty details updated.' : 'Faculty member added.');
    if (clean.password) setCreds({ role: 'faculty', name: clean.name, email: clean.email, password: clean.password });
    setForm(null);
  };

  return (
    <>
      <PageHeader
        icon={FaChalkboardTeacher}
        title="Faculty Management"
        subtitle="Add faculty members who can sign in to the faculty portal and assign their classes."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => { setErrors({}); setForm(EMPTY); }}>
            <FiPlus /> Add Faculty
          </button>
        }
      />
      <Card
        title={`Faculty Members (${list.length})`}
        actions={
          <div className="search">
            <FiSearch />
            <input placeholder="Search name, ID, department…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        }
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Faculty Name</th>
                <th>Faculty ID</th>
                <th>Department</th>
                <th>Email</th>
                <th>Assigned Class</th>
                <th>Section</th>
                <th>Account</th>
                <th className="right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr>
                  <td colSpan="9" className="center muted">
                    No faculty members found.
                  </td>
                </tr>
              )}
              {list.map((f, i) => (
                <tr key={f.id}>
                  <td>{i + 1}</td>
                  <td>
                    <div className="person">
                      <span className="avatar-sm">{f.name.replace(/^(Dr|Prof|Mr|Ms|Mrs)\.?\s*/i, '').charAt(0)}</span>
                      {f.name}
                    </div>
                  </td>
                  <td>
                    <span className="chip">{f.facultyId}</span>
                  </td>
                  <td>{f.department}</td>
                  <td>{f.email}</td>
                  <td>{f.assignedClass || '—'}</td>
                  <td>{f.assignedSection || '—'}</td>
                  <td>
                    <AccountStatus account={f.account} />
                  </td>
                  <td className="right nowrap">
                    <button type="button" className="icon-btn edit" title="Edit" onClick={() => { setErrors({}); setForm({ ...f, password: '' }); }}>
                      <FiEdit2 />
                    </button>
                    <button type="button" className="icon-btn danger" title="Delete" onClick={() => setToDelete(f)}>
                      <FiTrash2 />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="table-note">To give a faculty member access, set their email and a Login Password, then share the login details with them. They must choose their own password after the first login. To reset a forgotten password, edit the member and set a new one. Deleting a member removes their access immediately.</p>
      </Card>

      <Modal
        open={!!form}
        title={form?.id ? 'Edit Faculty' : 'Add Faculty'}
        onClose={() => setForm(null)}
        footer={
          <>
            <button type="button" className="btn btn-light" onClick={() => setForm(null)}>
              Cancel
            </button>
            <button type="submit" form="faculty-form" className="btn btn-primary" disabled={busy}>
              <FiSave /> {busy ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        {form && (
          <form id="faculty-form" onSubmit={submit} noValidate className="form-grid">
            <Field label="Faculty Name" required error={errors.name}>
              <input value={form.name} onChange={set('name')} maxLength={100} autoFocus />
            </Field>
            <Field label="Faculty ID" required error={errors.facultyId}>
              <input value={form.facultyId} onChange={set('facultyId')} placeholder="e.g. FAC004" />
            </Field>
            <Field label="Department" required error={errors.department}>
              <input value={form.department} onChange={set('department')} />
            </Field>
            <Field label="Email" required error={errors.email} hint="Used by the staff member to sign in">
              <input type="email" value={form.email} onChange={set('email')} maxLength={254} />
            </Field>
            <Field label="Assigned Class">
              <input value={form.assignedClass} onChange={set('assignedClass')} placeholder="e.g. BCA" />
            </Field>
            <Field label="Assigned Section">
              <input value={form.assignedSection} onChange={set('assignedSection')} placeholder="e.g. A" />
            </Field>
            <LoginPasswordField value={form.password || ''} onChange={(v) => setForm((f) => ({ ...f, password: v }))} error={errors.password} hasLogin={form.account && form.account !== 'none'} />
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        message={toDelete && `Delete faculty member ${toDelete.name} (${toDelete.facultyId})? They will no longer be able to log in.`}
        onConfirm={async () => {
          const res = await deleteFaculty(toDelete.id);
          toast(res.ok ? 'Faculty member deleted.' : res.error, res.ok ? 'info' : 'error');
        }}
        onClose={() => setToDelete(null)}
      />
      <CredentialsDialog creds={creds} onClose={() => setCreds(null)} />
    </>
  );
}
