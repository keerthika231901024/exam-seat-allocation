import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FiMail, FiLock, FiEye, FiEyeOff, FiAlertCircle, FiArrowRightCircle, FiCheckCircle, FiInfo, FiKey } from 'react-icons/fi';
import { MdMarkEmailRead } from 'react-icons/md';
import { post } from '../../api/client.js';
import { useApp } from '../../store/AppContext.jsx';
import { AuthFrame, EMAIL_RE } from './LoginShell.jsx';

const LOGIN = { admin: '/', faculty: '/faculty-login', student: '/student-login' };

export function passwordProblem(pw) {
  if (!pw) return 'Password is required.';
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 128) return 'Password must be at most 128 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain at least one letter and one number.';
  return '';
}

function TextInput({ icon: Icon, error, ...props }) {
  return (
    <>
      <div className={`input-icon ${error ? 'invalid' : ''}`}>
        <Icon />
        <input {...props} />
      </div>
      {error && <span className="input-error">{error}</span>}
    </>
  );
}

function PasswordInput({ error, ...props }) {
  const [show, setShow] = useState(false);
  return (
    <>
      <div className={`input-icon ${error ? 'invalid' : ''}`}>
        <FiLock />
        <input type={show ? 'text' : 'password'} maxLength={128} {...props} />
        <button type="button" className="eye" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
          {show ? <FiEyeOff /> : <FiEye />}
        </button>
      </div>
      {error && <span className="input-error">{error}</span>}
    </>
  );
}

function Done({ icon: Icon = FiCheckCircle, title, children, to, linkText }) {
  return (
    <>
      <span className="login-avatar login-avatar-success">
        <Icon />
      </span>
      <h2>{title}</h2>
      <p className="login-sub">{children}</p>
      {to && (
        <Link to={to} className="btn-login">
          {linkText} <FiArrowRightCircle />
        </Link>
      )}
    </>
  );
}

const ErrorBox = ({ children }) =>
  children ? (
    <div className="login-error" role="alert">
      <FiAlertCircle /> {children}
    </div>
  ) : null;

// ------------------------------------------------------------ change password --
const HOME = { admin: '/admin', faculty: '/faculty', student: '/student' };

/** Signed-in users change their own password; required after logging in with a temporary one. */
export function ChangePassword() {
  const { session, changePassword, logout, toast } = useApp();
  const navigate = useNavigate();
  const forced = !!session?.mustChangePassword;
  const [form, setForm] = useState({ current: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
  };

  const submit = async (ev) => {
    ev.preventDefault();
    setError('');
    const e = {};
    if (!form.current) e.current = 'Enter your current password.';
    const pw = passwordProblem(form.password);
    if (pw) e.password = pw;
    else if (form.password === form.current) e.password = 'Choose a password different from the current one.';
    else if (form.password !== form.confirm) e.confirm = 'Passwords do not match.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const res = await changePassword(form.current, form.password);
    setBusy(false);
    if (res.ok) {
      toast('Your password has been changed.');
      navigate(HOME[res.user.role], { replace: true });
    } else {
      setError(res.error);
      if (res.fields?.currentPassword) setErrors((x) => ({ ...x, current: res.fields.currentPassword }));
      if (res.fields?.newPassword) setErrors((x) => ({ ...x, password: res.fields.newPassword }));
    }
  };

  const signOut = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <AuthFrame onSubmit={submit}>
      <span className="login-avatar">
        <FiKey />
      </span>
      <h2>{forced ? 'Set Your Password' : 'Change Password'}</h2>
      <p className="login-sub">
        {forced
          ? `Welcome, ${session.name || session.email}. You signed in with a temporary password — please choose your own password to continue.`
          : 'Choose a new password for your account'}
      </p>
      <ErrorBox>{error}</ErrorBox>
      <PasswordInput placeholder="Current (temporary) Password" aria-label="Current password" value={form.current} onChange={set('current')} error={errors.current} autoComplete="current-password" autoFocus />
      <PasswordInput placeholder="New Password" aria-label="New password" value={form.password} onChange={set('password')} error={errors.password} autoComplete="new-password" />
      <PasswordInput placeholder="Confirm New Password" aria-label="Confirm new password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} autoComplete="new-password" />
      <p className="signup-hint">At least 8 characters, with at least one letter and one number.</p>
      <button type="submit" className="btn-login" disabled={busy}>
        {busy ? 'Saving…' : 'Save New Password'} <FiArrowRightCircle />
      </button>
      <div className="login-links">
        {!forced && <Link to={HOME[session.role]}>Back to Dashboard</Link>}
        <button type="button" className="link-btn" onClick={signOut}>
          Logout
        </button>
      </div>
    </AuthFrame>
  );
}

// ----------------------------------------------------------- forgot password --
export function ForgotPassword() {
  const { emailReset, ready } = useApp();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  const submit = async (ev) => {
    ev.preventDefault();
    setError('');
    if (!EMAIL_RE.test(email.trim())) return setFieldError('Enter a valid email address.');
    setBusy(true);
    try {
      const r = await post('/auth/forgot-password', { email: email.trim() });
      setDone(r.message);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthFrame onSubmit={(e) => e.preventDefault()}>
        <Done icon={MdMarkEmailRead} title="Check your email" to="/student-login" linkText="Back to Login">
          {done} The link is valid for 60 minutes.
        </Done>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame onSubmit={submit}>
      <span className="login-avatar">
        <FiKey />
      </span>
      <h2>Forgot Password</h2>
      <p className="login-sub">Enter your account email and we will send you a reset link</p>
      <ErrorBox>{error}</ErrorBox>
      {ready && !emailReset && !error && (
        <div className="demo-note">
          <FiInfo />
          <div>If you cannot sign in, ask the administrator (or the examination office, for students) to set a new temporary password for you.</div>
        </div>
      )}
      <TextInput
        icon={FiMail}
        type="email"
        placeholder="Enter Email Address"
        aria-label="Email address"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setFieldError('');
        }}
        error={fieldError}
        autoComplete="email"
        maxLength={254}
        autoFocus
      />
      <button type="submit" className="btn-login" disabled={busy}>
        {busy ? 'Sending…' : 'Send Reset Link'} <FiArrowRightCircle />
      </button>
      <div className="login-links">
        <Link to="/">
          <FiLock /> Admin Login
        </Link>
        <Link to="/faculty-login">
          <FiLock /> Faculty Login
        </Link>
        <Link to="/student-login">
          <FiLock /> Student Login
        </Link>
      </div>
    </AuthFrame>
  );
}

// ------------------------------------------------------------ reset password --
export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(token ? '' : 'This reset link is incomplete. Please request a new one.');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const submit = async (ev) => {
    ev.preventDefault();
    setError('');
    const e = {};
    const pw = passwordProblem(form.password);
    if (pw) e.password = pw;
    else if (form.password !== form.confirm) e.confirm = 'Passwords do not match.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const r = await post('/auth/reset-password', { token, password: form.password });
      setDone(r);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthFrame onSubmit={(e) => e.preventDefault()}>
        <Done title="Password changed" to={LOGIN[done.role] || '/'} linkText="Continue to Login">
          {done.message}
        </Done>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame onSubmit={submit}>
      <span className="login-avatar">
        <FiKey />
      </span>
      <h2>Reset Password</h2>
      <p className="login-sub">Choose a new password for your account</p>
      <ErrorBox>{error}</ErrorBox>
      <PasswordInput
        placeholder="New Password"
        aria-label="New password"
        value={form.password}
        onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
        error={errors.password}
        autoComplete="new-password"
        autoFocus
      />
      <PasswordInput
        placeholder="Confirm New Password"
        aria-label="Confirm new password"
        value={form.confirm}
        onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))}
        error={errors.confirm}
        autoComplete="new-password"
      />
      <button type="submit" className="btn-login" disabled={busy || !token}>
        {busy ? 'Saving…' : 'Set New Password'} <FiArrowRightCircle />
      </button>
      <div className="login-links">
        <Link to="/forgot-password">Request a new link</Link>
        <Link to="/student-login">Back to Login</Link>
      </div>
    </AuthFrame>
  );
}
