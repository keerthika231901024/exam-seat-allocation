import { useEffect } from 'react';
import { FiX, FiCheckCircle, FiAlertTriangle, FiInfo } from 'react-icons/fi';
import { useApp } from '../store/AppContext.jsx';
import { EmptyClassroom } from './Illustrations.jsx';

export function PageHeader({ icon: Icon, title, subtitle, actions }) {
  return (
    <div className="page-header">
      <div className="page-header-title">
        {Icon && (
          <span className="page-header-icon">
            <Icon />
          </span>
        )}
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </div>
  );
}

export function StatCard({ icon: Icon, label, value, color, hint }) {
  return (
    <div className={`stat-card stat-${color}`}>
      <span className="stat-icon">
        <Icon />
      </span>
      <div className="stat-body">
        <span className="stat-label">{label}</span>
        <strong className="stat-value">{value}</strong>
        {hint && <span className="stat-hint">{hint}</span>}
      </div>
    </div>
  );
}

export function Card({ title, icon: Icon, actions, children, className = '', dark }) {
  return (
    <section className={`card ${className}`}>
      {title && (
        <header className={`card-head ${dark ? 'card-head-dark' : ''}`}>
          <h2>
            {Icon && <Icon className="card-head-icon" />}
            {title}
          </h2>
          {actions && <div className="card-head-actions">{actions}</div>}
        </header>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

export function Modal({ open, title, onClose, children, footer, wide }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <FiX />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title = 'Please confirm', message, confirmText = 'Delete', onConfirm, onClose, danger = true }) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmText}
          </button>
        </>
      }
    >
      <p className="confirm-text">{message}</p>
    </Modal>
  );
}

export function Field({ label, error, children, hint, required }) {
  return (
    <label className={`field ${error ? 'has-error' : ''}`}>
      <span className="field-label">
        {label}
        {required && <em>*</em>}
      </span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function EmptyState({ title, text, action }) {
  return (
    <div className="empty-state">
      <EmptyClassroom />
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Alert({ type = 'info', children }) {
  const Icon = type === 'warning' || type === 'danger' ? FiAlertTriangle : type === 'success' ? FiCheckCircle : FiInfo;
  return (
    <div className={`alert alert-${type}`} role={type === 'danger' ? 'alert' : 'status'}>
      <Icon className="alert-icon" />
      <div>{children}</div>
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`}>
          {t.type === 'error' ? <FiAlertTriangle /> : t.type === 'info' ? <FiInfo /> : <FiCheckCircle />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}
