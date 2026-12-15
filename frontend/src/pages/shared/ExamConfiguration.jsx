import { useMemo, useState } from 'react';
import { FiPlus, FiTrash2, FiSave, FiEdit2, FiCheckCircle, FiClipboard, FiUsers, FiRefreshCw } from 'react-icons/fi';
import { useApp } from '../../store/AppContext.jsx';
import { Alert, Card, ConfirmDialog, Field, PageHeader } from '../../components/UI.jsx';
import { formatDate, formatTime, groupKey, studentGroupKey, toInt, uid } from '../../utils/helpers.js';

const blankClass = () => ({ id: uid('ec'), className: '', department: '', year: '', section: '', count: 0 });
const EMPTY = { name: '', subjectName: '', subjectCode: '', date: '', session: 'Morning', startTime: '10:00', endTime: '13:00', classes: [blankClass()] };

export default function ExamConfiguration({ role }) {
  const { data, saveExam, deleteExam, setActiveExam, toast } = useApp();
  const [form, setForm] = useState(() => {
    const active = data.exams.find((e) => e.id === data.activeExamId);
    return active ? structuredClone(active) : structuredClone(EMPTY);
  });
  const [errors, setErrors] = useState({});
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const recordCounts = useMemo(() => {
    const m = {};
    data.students.forEach((s) => {
      const k = studentGroupKey(s);
      m[k] = (m[k] || 0) + 1;
    });
    return m;
  }, [data.students]);

  const knownGroups = useMemo(() => {
    const m = new Map();
    data.students.forEach((s) => {
      const k = studentGroupKey(s);
      if (!m.has(k)) m.set(k, { className: s.className, department: s.department, year: s.year, section: s.section });
    });
    return [...m.values()];
  }, [data.students]);

  const total = form.classes.reduce((a, c) => a + toInt(c.count), 0);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setSession = (e) => {
    const session = e.target.value;
    setForm((f) => ({ ...f, session, ...(session === 'Morning' ? { startTime: '10:00', endTime: '13:00' } : { startTime: '14:00', endTime: '17:00' }) }));
  };
  const setClass = (id, k, v) =>
    setForm((f) => ({
      ...f,
      classes: f.classes.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, [k]: v };
        // auto-fill student count from records when class + section are known
        if ((k === 'className' || k === 'section') && next.className && next.section) {
          const n = recordCounts[groupKey(next.className, next.section)];
          if (n) next.count = n;
          const g = knownGroups.find((x) => groupKey(x.className, x.section) === groupKey(next.className, next.section));
          if (g) {
            next.department = next.department || g.department;
            next.year = next.year || g.year;
          }
        }
        return next;
      }),
    }));

  const setClassCount = (e) => {
    const n = Math.min(30, toInt(e.target.value));
    setForm((f) => {
      const classes = f.classes.slice(0, n);
      while (classes.length < n) classes.push(blankClass());
      return { ...f, classes };
    });
  };

  const syncFromRecords = () =>
    setForm((f) => ({ ...f, classes: f.classes.map((c) => ({ ...c, count: recordCounts[groupKey(c.className, c.section)] ?? c.count })) }));

  const loadAllGroups = () =>
    setForm((f) => ({
      ...f,
      classes: knownGroups.map((g) => ({ id: uid('ec'), ...g, count: recordCounts[groupKey(g.className, g.section)] })),
    }));

  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (!form.name.trim()) er.name = 'Examination name is required.';
    if (!form.subjectName.trim()) er.subjectName = 'Subject name is required.';
    if (!form.subjectCode.trim()) er.subjectCode = 'Subject code is required.';
    if (!form.date) er.date = 'Examination date is required.';
    if (!form.startTime) er.startTime = 'Required.';
    if (!form.endTime) er.endTime = 'Required.';
    else if (form.startTime && form.endTime <= form.startTime) er.endTime = 'End time must be after start time.';
    if (!form.classes.length) er.classes = 'Add at least one participating class.';
    const seen = new Set();
    form.classes.forEach((c, i) => {
      if (!c.className.trim() || !c.section.trim()) er[`c${i}`] = 'Class name and section are required.';
      const k = groupKey(c.className, c.section);
      if (seen.has(k)) er[`c${i}`] = 'This class and section is listed twice.';
      seen.add(k);
    });
    setErrors(er);
    if (Object.keys(er).length) return toast('Please correct the highlighted fields.', 'error');
    setBusy(true);
    const res = await saveExam({
      ...form,
      name: form.name.trim(),
      subjectName: form.subjectName.trim(),
      subjectCode: form.subjectCode.trim().toUpperCase(),
      classes: form.classes.map((c) => ({ ...c, className: c.className.trim(), section: c.section.trim().toUpperCase(), count: toInt(c.count) })),
    });
    setBusy(false);
    if (!res.ok) {
      const fe = {};
      Object.entries(res.fields || {}).forEach(([k, v]) => {
        const m = k.match(/^classes\.(\d+)/);
        fe[m ? `c${m[1]}` : k] = v;
      });
      setErrors(fe);
      return toast(res.error, 'error');
    }
    if (res.exam) setForm(structuredClone(res.exam));
    toast(form.id ? 'Examination updated.' : 'Examination created.');
  };

  return (
    <>
      <PageHeader
        icon={FiClipboard}
        title={role === 'faculty' ? 'Class and Section Details' : 'Examination Setup'}
        subtitle="Configure the examination and the classes and sections that will write it."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => { setErrors({}); setForm(structuredClone({ ...EMPTY, classes: [blankClass()] })); }}>
            <FiPlus /> New Examination
          </button>
        }
      />

      {data.exams.length > 0 && (
        <div className="exam-list">
          {data.exams.map((ex) => (
            <div key={ex.id} className={`exam-item ${ex.id === data.activeExamId ? 'active' : ''} ${ex.id === form.id ? 'editing' : ''}`}>
              <div>
                <strong>{ex.name}</strong>
                <span>
                  {ex.subjectName} ({ex.subjectCode}) · {formatDate(ex.date)} · {ex.session}
                </span>
                <span>
                  {ex.classes.length} class(es) · {ex.classes.reduce((a, c) => a + toInt(c.count), 0)} students
                </span>
              </div>
              <div className="exam-item-actions">
                {ex.id === data.activeExamId ? (
                  <span className="status status-green">
                    <FiCheckCircle /> Current
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-light"
                    onClick={async () => {
                      const res = await setActiveExam(ex.id);
                      toast(res.ok ? `${ex.name} set as current examination.` : res.error, res.ok ? 'success' : 'error');
                    }}
                  >
                    Set Current
                  </button>
                )}
                <button type="button" className="icon-btn edit" title="Edit" onClick={() => { setErrors({}); setForm(structuredClone(ex)); }}>
                  <FiEdit2 />
                </button>
                <button type="button" className="icon-btn danger" title="Delete" onClick={() => setToDelete(ex)}>
                  <FiTrash2 />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={submit} noValidate>
        <Card title={form.id ? `Edit: ${form.name || 'Examination'}` : 'New Examination'} icon={FiClipboard}>
          <div className="form-grid three">
            <Field label="Examination Name" required error={errors.name}>
              <input value={form.name} onChange={set('name')} placeholder="e.g. BCA 5th Semester Examination" />
            </Field>
            <Field label="Subject Name" required error={errors.subjectName}>
              <input value={form.subjectName} onChange={set('subjectName')} placeholder="e.g. Software Engineering" />
            </Field>
            <Field label="Subject Code" required error={errors.subjectCode}>
              <input value={form.subjectCode} onChange={set('subjectCode')} placeholder="e.g. BCA501" />
            </Field>
            <Field label="Examination Date" required error={errors.date}>
              <input type="date" value={form.date} onChange={set('date')} />
            </Field>
            <Field label="Session" required>
              <div className="segmented">
                {['Morning', 'Afternoon'].map((s) => (
                  <button type="button" key={s} className={form.session === s ? 'active' : ''} onClick={() => setSession({ target: { value: s } })}>
                    {s}
                  </button>
                ))}
              </div>
            </Field>
            <div className="form-grid two-inner">
              <Field label="Start Time" required error={errors.startTime}>
                <input type="time" value={form.startTime} onChange={set('startTime')} />
              </Field>
              <Field label="End Time" required error={errors.endTime}>
                <input type="time" value={form.endTime} onChange={set('endTime')} />
              </Field>
            </div>
          </div>
        </Card>

        <Card
          title="Participating Classes"
          icon={FiUsers}
          actions={
            <>
              <button type="button" className="btn btn-sm btn-light" onClick={loadAllGroups} disabled={!knownGroups.length} title="Add every class/section found in student records">
                Load from Records
              </button>
              <button type="button" className="btn btn-sm btn-light" onClick={syncFromRecords}>
                <FiRefreshCw /> Sync Counts
              </button>
            </>
          }
        >
          <div className="class-count-row">
            <Field label="Number of classes participating" hint="Class configuration fields are generated automatically.">
              <input type="number" min="0" max="30" value={form.classes.length} onChange={setClassCount} className="num-input" />
            </Field>
            <div className="total-pill">
              <span>Total Students</span>
              <strong>{total}</strong>
            </div>
          </div>
          {errors.classes && <Alert type="danger">{errors.classes}</Alert>}

          <div className="class-cards">
            {form.classes.map((c, i) => {
              const rec = recordCounts[groupKey(c.className, c.section)] || 0;
              return (
                <div key={c.id} className={`class-card ${errors[`c${i}`] ? 'invalid' : ''}`}>
                  <header>
                    <span className="class-num">Class {i + 1}</span>
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="Remove class"
                      onClick={() => setForm((f) => ({ ...f, classes: f.classes.filter((x) => x.id !== c.id) }))}
                    >
                      <FiTrash2 />
                    </button>
                  </header>
                  <div className="form-grid compact">
                    <Field label="Class Name">
                      <input value={c.className} onChange={(e) => setClass(c.id, 'className', e.target.value)} list="exam-class-list" placeholder="e.g. BCA" />
                    </Field>
                    <Field label="Department">
                      <input value={c.department} onChange={(e) => setClass(c.id, 'department', e.target.value)} />
                    </Field>
                    <Field label="Year">
                      <input value={c.year} onChange={(e) => setClass(c.id, 'year', e.target.value)} />
                    </Field>
                    <Field label="Section">
                      <input value={c.section} onChange={(e) => setClass(c.id, 'section', e.target.value)} maxLength={5} />
                    </Field>
                    <Field label="No. of Students" hint={c.className && c.section ? `${rec} in student records` : undefined}>
                      <input type="number" min="0" value={c.count} onChange={(e) => setClass(c.id, 'count', toInt(e.target.value))} />
                    </Field>
                  </div>
                  {errors[`c${i}`] && <span className="field-error">{errors[`c${i}`]}</span>}
                </div>
              );
            })}
            <button type="button" className="class-card add-card" onClick={() => setForm((f) => ({ ...f, classes: [...f.classes, blankClass()] }))}>
              <FiPlus />
              <span>Add Class</span>
            </button>
          </div>
          <datalist id="exam-class-list">
            {[...new Set(knownGroups.map((g) => g.className))].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <FiSave /> {busy ? 'Saving…' : form.id ? 'Update Examination' : 'Save Examination'}
            </button>
          </div>
        </Card>
      </form>

      <ConfirmDialog
        open={!!toDelete}
        message={toDelete && `Delete examination "${toDelete.name}"?`}
        onConfirm={async () => {
          const id = toDelete.id;
          const res = await deleteExam(id);
          if (!res.ok) return toast(res.error, 'error');
          setForm((f) => (f.id === id ? structuredClone({ ...EMPTY, classes: [blankClass()] }) : f));
          toast('Examination deleted.', 'info');
        }}
        onClose={() => setToDelete(null)}
      />
    </>
  );
}
