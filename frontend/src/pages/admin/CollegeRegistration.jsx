import { useState } from 'react';
import { FiSave, FiEdit2, FiMapPin, FiCalendar, FiHash, FiMail, FiPhone, FiUser } from 'react-icons/fi';
import { FaUniversity } from 'react-icons/fa';
import { useApp } from '../../store/AppContext.jsx';
import { Card, Field, PageHeader, Alert } from '../../components/UI.jsx';

const EMPTY = { name: '', code: '', address: '', academicYear: '', deptName: '', deptHead: '', deptEmail: '', deptPhone: '' };

export default function CollegeRegistration() {
  const { data, saveCollege, toast } = useApp();
  const [editing, setEditing] = useState(!data.college);
  const [form, setForm] = useState(data.college || EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (!form.name.trim()) er.name = 'College name is required.';
    if (!form.code.trim()) er.code = 'College code is required.';
    if (!form.address.trim()) er.address = 'Address is required.';
    if (!/^\d{4}\s*[-–]\s*\d{2,4}$/.test(form.academicYear.trim())) er.academicYear = 'Use the format 2026-2027 or 2026-27.';
    if (!form.deptName.trim()) er.deptName = 'Examination department name is required.';
    if (form.deptEmail && !/^\S+@\S+\.\S+$/.test(form.deptEmail)) er.deptEmail = 'Enter a valid email address.';
    if (form.deptPhone && !/^[+\d\s-]{7,15}$/.test(form.deptPhone)) er.deptPhone = 'Enter a valid phone number.';
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const res = await saveCollege(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, String(v ?? '').trim()])));
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fields || {});
      return toast(res.error, 'error');
    }
    setForm(res.data.college);
    setEditing(false);
    toast('College details saved successfully.');
  };

  const c = data.college;

  return (
    <>
      <PageHeader icon={FaUniversity} title="College Registration" subtitle="Register the institution and its examination department." />

      {c && !editing && (
        <div className="college-hero">
          <div className="college-hero-icon">
            <FaUniversity />
          </div>
          <div className="college-hero-main">
            <span className="chip chip-light">Code: {c.code}</span>
            <h2>{c.name}</h2>
            <p>
              <FiMapPin /> {c.address}
            </p>
            <p>
              <FiCalendar /> Academic Year {c.academicYear}
            </p>
          </div>
          <div className="college-dept">
            <h3>Examination Department</h3>
            <p>
              <strong>{c.deptName}</strong>
            </p>
            {c.deptHead && (
              <p>
                <FiUser /> {c.deptHead}
              </p>
            )}
            {c.deptEmail && (
              <p>
                <FiMail /> {c.deptEmail}
              </p>
            )}
            {c.deptPhone && (
              <p>
                <FiPhone /> {c.deptPhone}
              </p>
            )}
            <button type="button" className="btn btn-white" onClick={() => setEditing(true)}>
              <FiEdit2 /> Edit Details
            </button>
          </div>
        </div>
      )}

      {editing && (
        <Card title={c ? 'Edit College Details' : 'Register College'} icon={FiHash}>
          {!c && <Alert type="info">No college has been registered yet. The college name appears across the application only after you save it.</Alert>}
          <form onSubmit={submit} noValidate>
            <div className="form-grid">
              <Field label="College Name" required error={errors.name}>
                <input value={form.name} onChange={set('name')} placeholder="Enter college name" />
              </Field>
              <Field label="College Code" required error={errors.code}>
                <input value={form.code} onChange={set('code')} placeholder="Enter college code" />
              </Field>
              <Field label="Academic Year" required error={errors.academicYear}>
                <input value={form.academicYear} onChange={set('academicYear')} placeholder="e.g. 2026-2027" />
              </Field>
              <Field label="College Address" required error={errors.address}>
                <textarea rows={2} value={form.address} onChange={set('address')} placeholder="Street, city, state, PIN" />
              </Field>
            </div>
            <h3 className="form-section-title">Examination Department Details</h3>
            <div className="form-grid">
              <Field label="Department Name" required error={errors.deptName}>
                <input value={form.deptName} onChange={set('deptName')} placeholder="e.g. Office of the Controller of Examinations" />
              </Field>
              <Field label="Controller / Head of Examinations" error={errors.deptHead}>
                <input value={form.deptHead} onChange={set('deptHead')} placeholder="Name" />
              </Field>
              <Field label="Department Email" error={errors.deptEmail}>
                <input type="email" value={form.deptEmail} onChange={set('deptEmail')} placeholder="exam.office@college.edu" />
              </Field>
              <Field label="Department Phone" error={errors.deptPhone}>
                <input value={form.deptPhone} onChange={set('deptPhone')} placeholder="Phone number" />
              </Field>
            </div>
            <div className="form-actions">
              {c && (
                <button type="button" className="btn btn-light" onClick={() => { setForm(c); setErrors({}); setEditing(false); }}>
                  Cancel
                </button>
              )}
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <FiSave /> {busy ? 'Saving…' : 'Save College Details'}
              </button>
            </div>
          </form>
        </Card>
      )}
    </>
  );
}
