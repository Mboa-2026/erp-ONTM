import { ReactNode, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { X, Loader2, Inbox } from 'lucide-react';
import { STATUS } from '../lib/constants';

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const s = STATUS[status] ?? { label: status, tone: 'gray' };
  return <span className={`badge badge-${s.tone}`}><span className="dot" />{label ?? s.label}</span>;
}

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: string }) {
  return (
    <div className="page-header">
      <div>
        {back && <Link to={back} className="back-link">← Retour</Link>}
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="card-actions">{actions}</div>}
        </div>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

export function Field({ label, required, hint, error, children, full }: { label: string; required?: boolean; hint?: ReactNode; error?: string; children: ReactNode; full?: boolean }) {
  return (
    <label className={`field ${full ? 'full' : ''} ${error ? 'has-error' : ''}`}>
      <span className="field-label">{label}{required && <span className="req"> *</span>}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

export function Info({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <div className={`info ${full ? 'full' : ''}`}>
      <div className="info-label">{label}</div>
      <div className="info-value">{children || '—'}</div>
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export const Spinner = ({ label = 'Chargement…' }: { label?: string }) => (
  <div className="spinner"><Loader2 className="spin" size={22} /> {label}</div>
);

export const Empty = ({ children = 'Aucun élément.' }: { children?: ReactNode }) => (
  <div className="empty"><Inbox size={28} /><div>{children}</div></div>
);

export function ErrorBox({ children }: { children: ReactNode }) {
  return <div className="alert alert-error">{children}</div>;
}
