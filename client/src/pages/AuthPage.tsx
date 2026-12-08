import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LogIn, UserPlus, ShieldCheck, Workflow, FileCheck2 } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { Field } from '../components/ui';

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [form, setForm] = useState({ full_name: '', email: '', password: '', confirm: '', job_title: '', phone: '' });
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [regEnabled, setRegEnabled] = useState(true);
  useEffect(() => { api.get('/settings/public').then((s) => setRegEnabled(s.registration_enabled !== false)).catch(() => undefined); }, []);
  if (user) return <Navigate to={(loc.state as any)?.from ?? '/'} replace />;
  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setInfo('');
    if (mode === 'register' && form.password !== form.confirm) return setError('Les mots de passe ne correspondent pas.');
    setBusy(true);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else {
        const r = await register({ full_name: form.full_name, email: form.email, password: form.password, job_title: form.job_title, phone: form.phone });
        if (r.pending) { setInfo(r.message ?? 'Compte créé, en attente d\'activation.'); return; }
      }
      nav('/');
    } catch (err: any) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <div className="auth-hero">
        <img src="/api/settings/logo" alt="Madagascar Tourisme" className="auth-logo" onError={(e) => ((e.target as HTMLImageElement).src = '/logo.png')} />
        <h1>ERP ONTM</h1>
        <p>Workflow administratif et financier de l'Office National du Tourisme de Madagascar.</p>
        <ul>
          <li><Workflow size={18} /> Mémorandum → Bon de commande → Demande de paiement</li>
          <li><ShieldCheck size={18} /> Validation hiérarchique : Directeur, RPM, DAF, DE</li>
          <li><FileCheck2 size={18} /> Documents PDF, pièces jointes sécurisées, audit complet</li>
        </ul>
      </div>
      <div className="auth-panel">
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-tabs">
            <Link to="/login" className={mode === 'login' ? 'active' : ''}>Se connecter</Link>
            {regEnabled && <Link to="/register" className={mode === 'register' ? 'active' : ''}>S'inscrire</Link>}
          </div>
          <h2>{mode === 'login' ? 'Connexion à votre compte' : 'Créer un compte demandeur'}</h2>
          {error && <div className="alert alert-error">{error}</div>}
          {info && <div className="alert alert-ok">{info}</div>}
          {mode === 'register' && (
            <>
              <Field label="Nom complet" required><input value={form.full_name} onChange={set('full_name')} required autoComplete="name" /></Field>
              <div className="grid-2">
                <Field label="Fonction"><input value={form.job_title} onChange={set('job_title')} /></Field>
                <Field label="Téléphone"><input value={form.phone} onChange={set('phone')} autoComplete="tel" /></Field>
              </div>
            </>
          )}
          <Field label="Adresse e-mail" required><input type="email" value={form.email} onChange={set('email')} required autoComplete="email" /></Field>
          <Field label="Mot de passe" required hint={mode === 'register' ? '8 caractères minimum' : undefined}>
            <input type="password" value={form.password} onChange={set('password')} required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </Field>
          {mode === 'register' && <Field label="Confirmer le mot de passe" required><input type="password" value={form.confirm} onChange={set('confirm')} required autoComplete="new-password" /></Field>}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {mode === 'login' ? <><LogIn size={17} /> Se connecter</> : <><UserPlus size={17} /> Créer mon compte</>}
          </button>
          {mode === 'register' && <p className="muted small center">Les comptes créés ont le rôle « Demandeur ». L'administrateur attribue les autres rôles.</p>}
        </form>
      </div>
    </div>
  );
}
