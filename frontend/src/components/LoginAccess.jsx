import { useState } from 'react';
import { FiCopy, FiRefreshCw } from 'react-icons/fi';
import { Field, Modal } from './UI.jsx';

/** Random temporary password: 12 characters, always with letters and digits (no look-alike characters). */
export function generatePassword() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = letters + digits;
  const pick = (set) => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  const chars = [pick(letters), pick(digits), ...Array.from({ length: 10 }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function passwordProblem(pw) {
  if (!pw) return '';
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 128) return 'Password must be at most 128 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain at least one letter and one number.';
  return '';
}

/** "Login Password" field used by the admin / staff to create or reset someone's login. */
export function LoginPasswordField({ value, onChange, error, hasLogin }) {
  return (
    <Field
      label="Login Password"
      error={error}
      hint={hasLogin ? 'Leave blank to keep the current password, or set a new temporary one to reset it.' : 'Set a temporary password to give this person a login. They must change it after the first login.'}
    >
      <div className="login-pw">
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)} maxLength={128} autoComplete="off" spellCheck={false} placeholder={hasLogin ? 'Unchanged' : 'No login yet'} />
        <button type="button" className="btn btn-light" onClick={() => onChange(generatePassword())} title="Generate a random password">
          <FiRefreshCw /> Generate
        </button>
      </div>
    </Field>
  );
}

export function AccountStatus({ account }) {
  if (account === 'active') return <span className="status status-green">Active</span>;
  if (account === 'pending') return <span className="status status-orange">Must change password</span>;
  if (account === 'disabled') return <span className="status status-grey">Disabled</span>;
  return <span className="status status-grey">No login</span>;
}

const loginUrl = (role) => `${window.location.origin}/#${role === 'faculty' ? '/faculty-login' : '/student-login'}`;

/** Shown once after saving, so the details can be handed to the person. The password is not shown again. */
export function CredentialsDialog({ creds, onClose }) {
  const [copied, setCopied] = useState(false);
  if (!creds) return null;
  const text = `Examination Seat Allocation System\nWebsite: ${loginUrl(creds.role)}\nEmail: ${creds.email}\nTemporary password: ${creds.password}\nYou will be asked to choose your own password after you log in.`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Modal
      open
      title="Login details"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>
            Done
          </button>
          <button type="button" className="btn btn-primary" onClick={copy}>
            <FiCopy /> {copied ? 'Copied' : 'Copy details'}
          </button>
        </>
      }
    >
      <p className="confirm-text">Give these details to {creds.name}. The password will not be shown again.</p>
      <pre className="creds-box">{text}</pre>
    </Modal>
  );
}
