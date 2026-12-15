import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiMail, FiLock, FiEye, FiEyeOff, FiArrowRightCircle, FiAlertCircle, FiInfo } from 'react-icons/fi';
import { useApp } from '../../store/AppContext.jsx';
import { BrandMark } from '../../components/Illustrations.jsx';

const OTHER_LOGINS = [
  { role: 'admin', to: '/', label: 'Admin Login' },
  { role: 'faculty', to: '/faculty-login', label: 'Faculty Login' },
  { role: 'student', to: '/student-login', label: 'Student Login' },
];

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Page frame shared by every sign-in related screen (same look as the login page). */
export function AuthFrame({ children, onSubmit }) {
  const Card = onSubmit ? 'form' : 'div';
  return (
    <div className="login-page">
      <div className="login-bg" aria-hidden="true" />

      <div className="login-center">
        <header className="login-brand">
          <BrandMark size={52} />
          <div>
            <h1>Examination Seat Allocation System</h1>
            <p className="tagline">
              <span>Efficient</span>
              <i />
              <span>Transparent</span>
              <i />
              <span>Fair</span>
            </p>
          </div>
        </header>

        <Card className="login-card" onSubmit={onSubmit} noValidate={onSubmit ? true : undefined}>
          {children}
        </Card>

        <p className="login-footer">© {new Date().getFullYear()} Examination Cell · Secure access for authorised users</p>
      </div>
    </div>
  );
}

const NOTES = {
  admin: 'Administrator access only. Accounts for faculty and students are created by the administrator.',
  faculty: 'Use the email and password given to you by the administrator. You will be asked to set your own password after the first login.',
  student: 'Use the email and password given to you by the examination office. You will be asked to set your own password after the first login.',
};

export default function LoginShell({ role, title, subtitle, icon: Icon, redirect }) {
  const { login } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [authError, setAuthError] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  const validate = () => {
    const e = {};
    if (!form.email.trim()) e.email = 'Email is required.';
    else if (!EMAIL_RE.test(form.email.trim())) e.email = 'Enter a valid email address.';
    if (!form.password) e.password = 'Password is required.';
    setErrors(e);
    return !Object.keys(e).length;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    setAuthError('');
    if (!validate()) return;
    setBusy(true);
    const res = await login(role, form.email.trim(), form.password);
    setBusy(false);
    if (res.ok) navigate(res.user.mustChangePassword ? '/change-password' : redirect, { replace: true });
    else {
      setAuthError(res.error);
      setForm((f) => ({ ...f, password: '' }));
    }
  };

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
  };

  return (
    <AuthFrame>
      <span className="login-avatar">
        <Icon />
      </span>
      <h2>{title}</h2>
      <p className="login-sub">{subtitle}</p>

      <nav className="login-tabs" aria-label="Choose login type">
        {OTHER_LOGINS.map((l) => (
          <Link
            key={l.role}
            to={l.to}
            className={l.role === role ? 'active' : ''}
            aria-current={l.role === role ? 'page' : undefined}
          >
            {l.label.replace(' Login', '')}
          </Link>
        ))}
      </nav>

      <form className="login-form" onSubmit={submit} noValidate>
      {authError && (
        <div className="login-error" role="alert">
          <FiAlertCircle /> {authError}
        </div>
      )}

      <div className={`input-icon ${errors.email ? 'invalid' : ''}`}>
        <FiMail />
        <input
          type="email"
          placeholder="Enter Email Address"
          aria-label="Email address"
          value={form.email}
          onChange={set('email')}
          autoComplete="username"
          maxLength={254}
          autoFocus
        />
      </div>
      {errors.email && <span className="input-error">{errors.email}</span>}

      <div className={`input-icon ${errors.password ? 'invalid' : ''}`}>
        <FiLock />
        <input
          type={show ? 'text' : 'password'}
          placeholder="Enter Password"
          aria-label="Password"
          value={form.password}
          onChange={set('password')}
          autoComplete="current-password"
          maxLength={128}
        />
        <button type="button" className="eye" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
          {show ? <FiEyeOff /> : <FiEye />}
        </button>
      </div>
      {errors.password && <span className="input-error">{errors.password}</span>}

      <div className="login-forgot">
        <Link to="/forgot-password">Forgot password?</Link>
      </div>

      <button type="submit" className="btn-login" disabled={busy}>
        {busy ? 'Signing in…' : 'Login'} <FiArrowRightCircle />
      </button>

      </form>

      <div className="login-links">
        {OTHER_LOGINS.filter((l) => l.role !== role).map((l) => (
          <Link key={l.role} to={l.to}>
            <FiLock /> {l.label}
          </Link>
        ))}
      </div>

      <div className="demo-note">
        <FiInfo />
        <div>{NOTES[role]}</div>
      </div>
    </AuthFrame>
  );
}
