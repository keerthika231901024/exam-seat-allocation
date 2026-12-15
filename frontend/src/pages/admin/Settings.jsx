import { useRef, useState } from 'react';
import { FiSettings, FiTrash2, FiDownload, FiUpload, FiShield, FiInfo } from 'react-icons/fi';
import { useApp } from '../../store/AppContext.jsx';
import { Alert, Card, ConfirmDialog, PageHeader } from '../../components/UI.jsx';
import { get } from '../../api/client.js';

export default function Settings() {
  const { data, saveSettings, restoreBackup, clearAll, toast } = useApp();
  const [confirm, setConfirm] = useState(null);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const acc = data.accounts || { admin: 0, faculty: 0, student: 0, pending: 0 };

  const backup = async () => {
    try {
      const body = await get('/admin/backup');
      const blob = new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `seat_allocation_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const pickRestore = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 14 * 1024 * 1024) return toast('That file is too large to be a backup.', 'error');
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.students) || !Array.isArray(parsed.rooms)) throw new Error('bad');
      setPending(parsed);
      setConfirm('restore');
    } catch {
      toast('That file is not a valid backup.', 'error');
    }
  };

  const run = async (fn, okMsg) => {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    toast(res.ok ? okMsg : res.error, res.ok ? 'success' : 'error');
  };

  return (
    <>
      <PageHeader icon={FiSettings} title="Settings" subtitle="Application preferences, accounts and data management." />

      <div className="settings-grid">
        <Card title="Allocation Preferences" icon={FiSettings}>
          <label className="switch-row">
            <div>
              <strong>Publish automatically after generation</strong>
              <span>When enabled, students can see their seats as soon as an allocation is generated.</span>
            </div>
            <input
              type="checkbox"
              className="switch"
              checked={!!data.settings?.autoPublish}
              disabled={busy}
              onChange={(e) => run(() => saveSettings({ autoPublish: e.target.checked }), 'Preference saved.')}
            />
          </label>
        </Card>

        <Card title="User Accounts" icon={FiShield}>
          <Alert type="info">
            There is no public sign-up. You create staff logins under Faculty Management, and staff (or you) create student logins under Student Management by
            setting an email and a temporary password. Everyone must choose their own password after the first login. Passwords are stored only as secure hashes.
          </Alert>
          <table className="table compact-table">
            <tbody>
              <tr>
                <th>Administrators</th>
                <td>{acc.admin}</td>
              </tr>
              <tr>
                <th>Staff accounts</th>
                <td>{acc.faculty}</td>
              </tr>
              <tr>
                <th>Student accounts</th>
                <td>{acc.student}</td>
              </tr>
              <tr>
                <th>Waiting for first login (temporary password)</th>
                <td>{acc.pending}</td>
              </tr>
            </tbody>
          </table>
        </Card>

        <Card title="Data Management" icon={FiInfo}>
          <p className="muted">All records are stored in the server database. Backups contain college, staff, student, examination, room and allocation records (no passwords).</p>
          <div className="settings-actions">
            <button type="button" className="btn btn-light" onClick={backup} disabled={busy}>
              <FiDownload /> Download Backup
            </button>
            <button type="button" className="btn btn-light" onClick={() => fileRef.current?.click()} disabled={busy}>
              <FiUpload /> Restore Backup
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={pickRestore} />
            <button type="button" className="btn btn-danger" onClick={() => setConfirm('clear')} disabled={busy}>
              <FiTrash2 /> Clear All Data
            </button>
          </div>
          <ul className="data-counts">
            <li>
              Students <b>{data.students.length}</b>
            </li>
            <li>
              Faculty <b>{data.faculty.length}</b>
            </li>
            <li>
              Rooms <b>{data.rooms.length}</b>
            </li>
            <li>
              Examinations <b>{data.exams.length}</b>
            </li>
          </ul>
        </Card>
      </div>

      <ConfirmDialog
        open={confirm === 'restore'}
        title="Restore this backup?"
        message={
          pending &&
          `Current records will be replaced with the backup from ${String(pending.exportedAt || '').slice(0, 10) || 'the selected file'} (${pending.students.length} students, ${pending.rooms.length} rooms). Existing logins stay linked to matching records.`
        }
        confirmText="Restore Backup"
        danger={false}
        onConfirm={() => run(() => restoreBackup(pending), 'Backup restored.')}
        onClose={() => {
          setConfirm(null);
          setPending(null);
        }}
      />
      <ConfirmDialog
        open={confirm === 'clear'}
        title="Clear all data?"
        message="Every college, staff, student, examination, room and allocation record will be permanently deleted from the database. Staff and student logins are removed with their records. Administrator accounts are kept."
        confirmText="Clear Everything"
        onConfirm={() => run(clearAll, 'All data cleared.')}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}
