import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, RefreshCw, Upload, RotateCcw, ArrowUp, ArrowDown, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { useFetch } from '../../lib/useFetch';
import { ROLE_LABELS, ANNEX_LABELS } from '../../lib/constants';
import { fdatetime, money } from '../../lib/format';
import { BudgetCategory, Role, Supplier } from '../../lib/types';
import DataTable from '../../components/DataTable';
import { Card, ErrorBox, Field, Modal, PageHeader, Spinner } from '../../components/ui';

// =========================== Fournisseurs ===========================
export function SuppliersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<Supplier[]>('/suppliers');
  const [edit, setEdit] = useState<Partial<Supplier> | null>(null);
  const canManage = ['ADMIN', 'DAF', 'RPM'].includes(user!.role);
  const canBank = ['ADMIN', 'DAF'].includes(user!.role);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const body = { ...edit, active: edit?.active ?? true };
      if (edit?.id) await api.put(`/suppliers/${edit.id}`, body); else await api.post('/suppliers', body);
      toast.success('Fournisseur enregistré.'); setEdit(null); reload();
    } catch (err) { toast.error(err); }
  };
  const f = (k: keyof Supplier) => ({ value: (edit?.[k] as string) ?? '', onChange: (e: any) => setEdit({ ...edit, [k]: e.target.value }) });
  return (
    <>
      <PageHeader title="Fournisseurs et prestataires" actions={canManage && <button className="btn btn-primary" onClick={() => setEdit({ active: true })}><Plus size={16} /> Nouveau fournisseur</button>} />
      <Card>
        {error && <ErrorBox>{error}</ErrorBox>}
        {loading && !data ? <Spinner /> : (
          <DataTable rows={data ?? []} searchKeys={['raison_sociale', 'contact_name', 'nif', 'stat', 'email']} empty="Aucun fournisseur enregistré."
            columns={[
              { key: 'raison_sociale', label: 'Raison sociale' }, { key: 'contact_name', label: 'Contact' }, { key: 'address', label: 'Adresse', className: 'cell-wrap' },
              { key: 'phone', label: 'Téléphone' }, { key: 'email', label: 'E-mail' }, { key: 'nif', label: 'NIF' }, { key: 'stat', label: 'STAT' },
              { key: 'active', label: 'État', render: (r) => (r.active ? <span className="pill pill-ok">Actif</span> : <span className="pill">Inactif</span>) },
              ...(canManage ? [{ key: 'e', label: '', render: (r: Supplier) => <button className="icon-btn" aria-label="Modifier" onClick={(ev) => { ev.stopPropagation(); setEdit(r); }}><Pencil size={16} /></button> }] : []),
            ]} />
        )}
      </Card>
      {edit && (
        <Modal title={edit.id ? 'Modifier le fournisseur' : 'Nouveau fournisseur'} onClose={() => setEdit(null)} wide
          footer={<><button className="btn btn-ghost" onClick={() => setEdit(null)}>Annuler</button><button className="btn btn-primary" form="sup-form">Enregistrer</button></>}>
          <form id="sup-form" className="form-grid" onSubmit={save}>
            <Field label="Raison sociale" required full><input required {...f('raison_sociale')} /></Field>
            <Field label="Nom du contact"><input {...f('contact_name')} /></Field>
            <Field label="Téléphone"><input {...f('phone')} /></Field>
            <Field label="E-mail"><input type="email" {...f('email')} /></Field>
            <Field label="Adresse"><input {...f('address')} /></Field>
            <Field label="NIF"><input {...f('nif')} /></Field>
            <Field label="STAT"><input {...f('stat')} /></Field>
            {canBank && <Field label="Coordonnées bancaires (accès restreint DAF / Admin)" full><textarea rows={2} {...f('bank_details')} /></Field>}
            <label className="check full"><input type="checkbox" checked={edit.active ?? true} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Actif (sélectionnable dans les bons de commande)</label>
          </form>
        </Modal>
      )}
    </>
  );
}

// =========================== Budget ===========================
export function BudgetPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = ['ADMIN', 'DAF'].includes(user!.role);
  const { data: tree, reload: reloadTree } = useFetch<BudgetCategory[]>('/budget/tree');
  const { data: status, reload: reloadStatus } = useFetch<any[]>('/budget/status');
  const [tab, setTab] = useState<'status' | 'config' | 'movements'>('status');
  const [cat, setCat] = useState<any>(null);
  const [line, setLine] = useState<any>(null);
  const [adj, setAdj] = useState<any>(null);
  const [lineFilter, setLineFilter] = useState('');
  const { data: movements, reload: reloadMov } = useFetch<any[]>(`/budget/movements${lineFilter ? `?line_id=${lineFilter}` : ''}`);
  const reload = () => { reloadTree(); reloadStatus(); reloadMov(); };
  const method = status?.[0]?.method === 'PAYE' ? 'prévisionnel − payé' : 'prévisionnel − engagé';

  const saveCat = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const b = { name: cat.name, kind: cat.kind, sort_order: Number(cat.sort_order ?? 0), active: cat.active ?? true };
      if (cat.id) await api.put(`/budget/categories/${cat.id}`, b); else await api.post('/budget/categories', b);
      toast.success('Volet enregistré.'); setCat(null); reload();
    } catch (err) { toast.error(err); }
  };
  const saveLine = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const b = { category_id: Number(line.category_id), code: line.code, label: line.label, budget_previsionnel: Number(line.budget_previsionnel ?? 0), sort_order: Number(line.sort_order ?? 0), active: line.active ?? true };
      if (line.id) await api.put(`/budget/lines/${line.id}`, b); else await api.post('/budget/lines', b);
      toast.success('Code budgétaire enregistré.'); setLine(null); reload();
    } catch (err) { toast.error(err); }
  };
  const saveAdj = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.post('/budget/movements', { budget_line_id: Number(adj.budget_line_id), amount: Number(adj.amount), note: adj.note }); toast.success('Ajustement enregistré.'); setAdj(null); reload(); } catch (err) { toast.error(err); }
  };

  const totals = useMemo(() => (status ?? []).filter((s) => s.kind === 'DEPENSE').reduce((a, s) => ({ p: a.p + s.previsionnel, e: a.e + s.engage, y: a.y + s.paye, d: a.d + s.disponible }), { p: 0, e: 0, y: 0, d: 0 }), [status]);

  return (
    <>
      <PageHeader title="Codes et volets budgétaires" subtitle={`Budget disponible = ${method} (méthode paramétrable)`}
        actions={canManage && <>
          <button className="btn btn-outline" onClick={() => setCat({ kind: 'DEPENSE', active: true, sort_order: 0 })}><Plus size={16} /> Volet</button>
          <button className="btn btn-primary" onClick={() => setLine({ active: true, category_id: tree?.[0]?.id, budget_previsionnel: 0 })}><Plus size={16} /> Code budgétaire</button>
        </>} />
      <div className="tabs tabs-page">
        <button className={tab === 'status' ? 'active' : ''} onClick={() => setTab('status')}>Suivi budgétaire</button>
        <button className={tab === 'config' ? 'active' : ''} onClick={() => setTab('config')}>Configuration volets / codes</button>
        <button className={tab === 'movements' ? 'active' : ''} onClick={() => setTab('movements')}>Historique des mouvements</button>
      </div>
      {tab === 'status' && (
        <>
          <div className="kpis kpis-money">
            <div className="kpi"><div><div className="kpi-value">{money(totals.p)}</div><div className="kpi-label">Budget prévisionnel (dépenses)</div></div></div>
            <div className="kpi"><div><div className="kpi-value">{money(totals.e)}</div><div className="kpi-label">Budget engagé</div></div></div>
            <div className="kpi"><div><div className="kpi-value">{money(totals.y)}</div><div className="kpi-label">Dépenses payées</div></div></div>
            <div className="kpi"><div><div className="kpi-value">{money(totals.d)}</div><div className="kpi-label">Budget disponible</div></div></div>
          </div>
          <Card>
            {!status ? <Spinner /> : (
              <DataTable rows={status} searchKeys={['code', 'label', 'category']}
                columns={[
                  { key: 'category', label: 'Volet', className: 'cell-wrap' }, { key: 'code', label: 'Code', render: (r) => <span className="code">{r.code}</span> },
                  { key: 'label', label: 'Libellé', className: 'cell-wrap' },
                  { key: 'previsionnel', label: 'Prévisionnel', align: 'right', render: (r) => money(r.previsionnel) },
                  { key: 'engage', label: 'Engagé', align: 'right', render: (r) => money(r.engage) },
                  { key: 'paye', label: 'Payé', align: 'right', render: (r) => money(r.paye) },
                  { key: 'disponible', label: 'Disponible', align: 'right', render: (r) => <span className={r.disponible < 0 ? 'text-danger' : ''}>{money(r.disponible)}</span> },
                  ...(canManage ? [{ key: 'a', label: '', render: (r: any) => <button className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); setAdj({ budget_line_id: r.budget_line_id, amount: 0, note: '' }); }}>Ajuster</button> }] : []),
                ]} />
            )}
          </Card>
        </>
      )}
      {tab === 'config' && (tree ?? []).map((c) => (
        <Card key={c.id} title={<>{c.name} <span className={`pill ${c.kind === 'RECETTE' ? 'pill-info' : ''}`}>{c.kind === 'RECETTE' ? 'Recettes' : 'Dépenses'}</span> {!c.active && <span className="pill">Désactivé</span>}</>}
          actions={canManage && <button className="icon-btn" aria-label="Modifier le volet" onClick={() => setCat(c)}><Pencil size={16} /></button>}>
          <div className="table-scroll"><table className="table compact-table">
            <thead><tr><th>Code</th><th>Libellé</th><th className="t-right">Budget prévisionnel</th><th>État</th>{canManage && <th />}</tr></thead>
            <tbody>{c.lines.map((l) => (
              <tr key={l.id} className={l.active ? '' : 'inactive'}>
                <td><span className="code">{l.code}</span></td><td className="cell-wrap">{l.label}</td><td className="t-right">{money(l.budget_previsionnel)}</td>
                <td>{l.active ? <span className="pill pill-ok">Actif</span> : <span className="pill">Désactivé</span>}</td>
                {canManage && <td><button className="icon-btn" aria-label="Modifier" onClick={() => setLine(l)}><Pencil size={15} /></button></td>}
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      ))}
      {tab === 'movements' && (
        <Card>
          <DataTable rows={movements ?? []} searchKeys={['code', 'dp_number', 'note', 'movement_type']}
            filters={<select value={lineFilter} onChange={(e) => setLineFilter(e.target.value)}><option value="">Toutes les lignes</option>{(tree ?? []).flatMap((c) => c.lines).map((l) => <option key={l.id} value={l.id}>{l.code} – {l.label.slice(0, 50)}</option>)}</select>}
            empty="Aucun mouvement budgétaire."
            columns={[
              { key: 'created_at', label: 'Date', render: (r) => fdatetime(r.created_at) }, { key: 'code', label: 'Code', render: (r) => <span className="code">{r.code}</span> },
              { key: 'movement_type', label: 'Type' }, { key: 'amount', label: 'Montant', align: 'right', render: (r) => money(r.amount) },
              { key: 'dp_number', label: 'DP' }, { key: 'note', label: 'Note', className: 'cell-wrap' }, { key: 'created_by_name', label: 'Par' },
            ]} />
        </Card>
      )}
      {cat && (
        <Modal title={cat.id ? 'Modifier le volet' : 'Nouveau volet budgétaire'} onClose={() => setCat(null)}
          footer={<><button className="btn btn-ghost" onClick={() => setCat(null)}>Annuler</button><button className="btn btn-primary" form="cat-form">Enregistrer</button></>}>
          <form id="cat-form" className="form-grid" onSubmit={saveCat}>
            <Field label="Nom du volet" required full><input required value={cat.name ?? ''} onChange={(e) => setCat({ ...cat, name: e.target.value })} /></Field>
            <Field label="Nature"><select value={cat.kind} onChange={(e) => setCat({ ...cat, kind: e.target.value })}><option value="DEPENSE">Dépenses</option><option value="RECETTE">Recettes</option></select></Field>
            <Field label="Ordre d'affichage"><input type="number" value={cat.sort_order ?? 0} onChange={(e) => setCat({ ...cat, sort_order: e.target.value })} /></Field>
            <label className="check full"><input type="checkbox" checked={cat.active ?? true} onChange={(e) => setCat({ ...cat, active: e.target.checked })} /> Actif</label>
          </form>
        </Modal>
      )}
      {line && (
        <Modal title={line.id ? 'Modifier le code budgétaire' : 'Nouveau code budgétaire'} onClose={() => setLine(null)} wide
          footer={<><button className="btn btn-ghost" onClick={() => setLine(null)}>Annuler</button><button className="btn btn-primary" form="line-form">Enregistrer</button></>}>
          <form id="line-form" className="form-grid" onSubmit={saveLine}>
            <Field label="Volet" required><select value={line.category_id} onChange={(e) => setLine({ ...line, category_id: e.target.value })}>{(tree ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Code budgétaire" required><input required value={line.code ?? ''} onChange={(e) => setLine({ ...line, code: e.target.value })} /></Field>
            <Field label="Libellé" required full><textarea required rows={2} value={line.label ?? ''} onChange={(e) => setLine({ ...line, label: e.target.value })} /></Field>
            <Field label="Budget prévisionnel (MGA)"><input type="number" min={0} value={line.budget_previsionnel ?? 0} onChange={(e) => setLine({ ...line, budget_previsionnel: e.target.value })} /></Field>
            <Field label="Ordre"><input type="number" value={line.sort_order ?? 0} onChange={(e) => setLine({ ...line, sort_order: e.target.value })} /></Field>
            <label className="check full"><input type="checkbox" checked={line.active ?? true} onChange={(e) => setLine({ ...line, active: e.target.checked })} /> Actif (sélectionnable par les demandeurs)</label>
          </form>
        </Modal>
      )}
      {adj && (
        <Modal title="Ajustement budgétaire (engagé)" onClose={() => setAdj(null)}
          footer={<><button className="btn btn-ghost" onClick={() => setAdj(null)}>Annuler</button><button className="btn btn-primary" form="adj-form">Enregistrer</button></>}>
          <form id="adj-form" className="form-grid one" onSubmit={saveAdj}>
            <p className="muted small">Montant positif = augmente l'engagé ; négatif = le diminue. Tracé dans l'historique des mouvements.</p>
            <Field label="Montant (MGA)" required><input type="number" required value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} /></Field>
            <Field label="Motif" required><textarea required minLength={3} rows={2} value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} /></Field>
          </form>
        </Modal>
      )}
    </>
  );
}

// =========================== Utilisateurs ===========================
export function UsersPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<any[]>('/users');
  const [edit, setEdit] = useState<any>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const body = { email: edit.email, full_name: edit.full_name, job_title: edit.job_title || null, phone: edit.phone || null, role: edit.role, active: edit.active ?? true, password: edit.password || '' };
      if (edit.id) await api.put(`/users/${edit.id}`, body); else await api.post('/users', body);
      toast.success('Utilisateur enregistré.'); setEdit(null); reload();
    } catch (err) { toast.error(err); }
  };
  return (
    <>
      <PageHeader title="Utilisateurs et rôles" subtitle="Chaque intervenant dispose de son propre compte ; les droits sont vérifiés côté serveur."
        actions={<button className="btn btn-primary" onClick={() => setEdit({ role: 'DEMANDEUR', active: true })}><Plus size={16} /> Nouvel utilisateur</button>} />
      <div className="role-legend card">
        {Object.entries({
          DEMANDEUR: 'Crée les mémorandums, complète BC et DP, suit ses demandes.',
          DIRECTEUR: 'Examine, valide ou refuse les demandes qui lui sont rattachées.',
          RPM: 'Contrôle la passation de marchés : valide, refuse ou retourne.',
          DAF: 'Contrôles financiers et budgétaires, dérogations, paiement.',
          DE: 'Approbation finale et autorisation du paiement.',
          ADMIN: 'Gère utilisateurs, rôles, paramètres et référentiels.',
        }).map(([r, d]) => <div key={r}><strong>{ROLE_LABELS[r as Role]}</strong><span>{d}</span></div>)}
      </div>
      <Card>
        {error && <ErrorBox>{error}</ErrorBox>}
        {loading && !data ? <Spinner /> : (
          <DataTable rows={data ?? []} searchKeys={['full_name', 'email', 'role', 'job_title']}
            columns={[
              { key: 'full_name', label: 'Nom' }, { key: 'email', label: 'E-mail' }, { key: 'job_title', label: 'Fonction' },
              { key: 'role', label: 'Rôle', render: (r) => <span className="pill pill-info">{ROLE_LABELS[r.role as Role]}</span> },
              { key: 'active', label: 'État', render: (r) => (r.active ? <span className="pill pill-ok">Actif</span> : <span className="pill pill-warn">Inactif</span>) },
              { key: 'last_login_at', label: 'Dernière connexion', render: (r) => fdatetime(r.last_login_at) },
              { key: 'e', label: '', render: (r) => <button className="icon-btn" aria-label="Modifier" onClick={(ev) => { ev.stopPropagation(); setEdit({ ...r, password: '' }); }}><Pencil size={16} /></button> },
            ]} />
        )}
      </Card>
      {edit && (
        <Modal title={edit.id ? "Modifier l'utilisateur" : 'Nouvel utilisateur'} onClose={() => setEdit(null)} wide
          footer={<><button className="btn btn-ghost" onClick={() => setEdit(null)}>Annuler</button><button className="btn btn-primary" form="user-form">Enregistrer</button></>}>
          <form id="user-form" className="form-grid" onSubmit={save}>
            <Field label="Nom complet" required><input required value={edit.full_name ?? ''} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></Field>
            <Field label="E-mail" required><input type="email" required value={edit.email ?? ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Fonction"><input value={edit.job_title ?? ''} onChange={(e) => setEdit({ ...edit, job_title: e.target.value })} /></Field>
            <Field label="Téléphone"><input value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label="Rôle" required><select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label={edit.id ? 'Nouveau mot de passe (laisser vide pour conserver)' : 'Mot de passe'} required={!edit.id} hint="8 caractères minimum">
              <input type="password" minLength={8} required={!edit.id} value={edit.password ?? ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} autoComplete="new-password" />
            </Field>
            <label className="check full"><input type="checkbox" checked={edit.active ?? true} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Compte actif</label>
          </form>
        </Modal>
      )}
    </>
  );
}

// =========================== Audit ===========================
export function AuditPage() {
  const [f, setF] = useState({ action: '', entity_type: '', from: '', to: '' });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const { data, loading, error } = useFetch<any[]>(`/audit${qs ? `?${qs}` : ''}`);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <PageHeader title="Historique et journal d'audit" subtitle="Toutes les opérations sensibles sont tracées (utilisateur, date, heure, détails)." />
      <div className="filters card">
        <label>Action<input value={f.action} onChange={set('action')} placeholder="ex. DECISION" /></label>
        <label>Objet<select value={f.entity_type} onChange={set('entity_type')}><option value="">Tous</option><option value="MEMO">Mémorandum</option><option value="BC">Bon de commande</option><option value="DP">Demande de paiement</option><option value="USER">Utilisateur</option><option value="SUPPLIER">Fournisseur</option><option value="BUDGET_LINE">Code budgétaire</option><option value="SETTINGS">Paramètres</option></select></label>
        <label>Du<input type="date" value={f.from} onChange={set('from')} /></label>
        <label>Au<input type="date" value={f.to} onChange={set('to')} /></label>
      </div>
      <Card>
        {error && <ErrorBox>{error}</ErrorBox>}
        {loading && !data ? <Spinner /> : (
          <DataTable rows={data ?? []} searchKeys={['action', 'full_name', 'entity_type']}
            columns={[
              { key: 'created_at', label: 'Date / heure', render: (r) => fdatetime(r.created_at) },
              { key: 'full_name', label: 'Utilisateur', render: (r) => r.full_name ?? 'Système' },
              { key: 'action', label: 'Action', render: (r) => <span className="code">{r.action}</span> },
              { key: 'entity_type', label: 'Objet', render: (r) => (r.entity_type ? `${r.entity_type} #${r.entity_id ?? ''}` : '—') },
              { key: 'details', label: 'Détails', className: 'cell-wrap details-cell', render: (r) => <code>{JSON.stringify(r.details)?.slice(0, 220)}</code> },
              { key: 'ip', label: 'IP' },
            ]} />
        )}
      </Card>
    </>
  );
}

// =========================== Journal des e-mails ===========================
export function EmailLogPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<any[]>('/notifications/log');
  const label: Record<string, string> = { ENVOYE: 'Envoyé', ECHEC: 'Échec', SIMULE: 'Journalisé (SMTP non configuré)', EN_ATTENTE: 'En attente' };
  return (
    <>
      <PageHeader title="Journal des e-mails" subtitle="Dates et statuts des notifications ; erreurs d'envoi journalisées."
        actions={<button className="btn btn-outline" onClick={reload}><RefreshCw size={16} /> Actualiser</button>} />
      <Card>
        {error && <ErrorBox>{error}</ErrorBox>}
        {loading && !data ? <Spinner /> : (
          <DataTable rows={data ?? []} searchKeys={['to_email', 'subject', 'email_status', 'full_name']}
            columns={[
              { key: 'created_at', label: 'Date', render: (r) => fdatetime(r.created_at) },
              { key: 'to_email', label: 'Destinataire', render: (r) => <>{r.full_name}<div className="muted small">{r.to_email}</div></> },
              { key: 'subject', label: 'Objet', className: 'cell-wrap' },
              { key: 'email_status', label: 'Statut', render: (r) => <span className={`pill ${r.email_status === 'ENVOYE' ? 'pill-ok' : r.email_status === 'ECHEC' ? 'pill-danger' : 'pill-warn'}`}>{label[r.email_status]}</span> },
              { key: 'email_error', label: 'Erreur', className: 'cell-wrap small' },
              { key: 'r', label: '', render: (r) => r.email_status !== 'ENVOYE' && <button className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); api.post(`/notifications/${r.id}/resend`).then(() => { toast.success('Renvoi effectué.'); reload(); }).catch(toast.error); }}>Renvoyer</button> },
            ]} />
        )}
      </Card>
    </>
  );
}

// =========================== Paramètres ===========================
const VALIDATORS: Role[] = ['DIRECTEUR', 'RPM', 'DAF', 'DE'];

function CircuitEditor({ value, onChange }: { value: Role[]; onChange: (v: Role[]) => void }) {
  const move = (i: number, d: number) => { const v = [...value]; [v[i], v[i + d]] = [v[i + d], v[i]]; onChange(v); };
  return (
    <div className="circuit-editor">
      <span className="pill">Demandeur</span>
      {value.map((r, i) => (
        <span key={r} className="pill pill-info">
          → {ROLE_LABELS[r]}
          <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter"><ArrowUp size={12} /></button>
          <button type="button" className="icon-btn" disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label="Descendre"><ArrowDown size={12} /></button>
          <button type="button" className="icon-btn" disabled={value.length === 1} onClick={() => onChange(value.filter((x) => x !== r))} aria-label="Retirer"><X size={12} /></button>
        </span>
      ))}
      {VALIDATORS.filter((r) => !value.includes(r)).map((r) => (
        <button key={r} type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([...value, r])}><Plus size={12} /> {ROLE_LABELS[r]}</button>
      ))}
    </div>
  );
}

function ListEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [n, setN] = useState('');
  return (
    <div className="list-editor">
      {value.map((v) => <span key={v} className="pill">{v}<button type="button" className="icon-btn" onClick={() => onChange(value.filter((x) => x !== v))} aria-label="Retirer"><X size={12} /></button></span>)}
      <input value={n} onChange={(e) => setN(e.target.value)} placeholder="Ajouter…" onKeyDown={(e) => { if (e.key === 'Enter' && n.trim()) { e.preventDefault(); onChange([...value, n.trim()]); setN(''); } }} />
    </div>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user!.role === 'ADMIN';
  const { data, reload } = useFetch<any>('/settings');
  const [s, setS] = useState<any>(null);
  const [logoV, setLogoV] = useState(Date.now());
  useEffect(() => { if (data) setS(structuredClone(data)); }, [data]);
  if (!s) return <Spinner />;
  const set = (k: string, v: any) => setS({ ...s, [k]: v });
  const DAF_KEYS = ['taxes', 'exchange_rates', 'budget_control', 'budget_method', 'objectifs', 'bailleurs'];
  const save = async () => {
    const keys = isAdmin ? Object.keys(s).filter((k) => !['smtp_configured', 'logo_file'].includes(k)) : DAF_KEYS;
    try {
      await api.put('/settings', Object.fromEntries(keys.map((k) => [k, s[k]])));
      toast.success('Paramètres enregistrés.'); reload();
    } catch (e) { toast.error(e); }
  };
  const uploadLogo = async (file?: File) => {
    if (!file) return;
    const fd = new FormData(); fd.append('file', file);
    try { await api.upload('/settings/logo', fd); setLogoV(Date.now()); toast.success('Logo mis à jour.'); } catch (e) { toast.error(e); }
  };
  const txt = (k: string) => ({ value: s[k] ?? '', onChange: (e: any) => set(k, e.target.value), disabled: !isAdmin });

  return (
    <>
      <PageHeader title="Paramètres" subtitle={isAdmin ? 'Configuration générale de l\'ERP ONTM' : 'En tant que DAF, vous pouvez modifier les taxes, taux de change et le contrôle budgétaire.'}
        actions={<button className="btn btn-primary" onClick={save}>Enregistrer les paramètres</button>} />
      <div className="settings-grid">
        <Card title="Organisation et destinataires">
          <div className="form-grid">
            <Field label="Nom de l'organisation" full><input {...txt('org_name')} /></Field>
            <Field label="Sigle"><input {...txt('org_short')} /></Field>
            <Field label="Contact"><input {...txt('org_contact')} /></Field>
            <Field label="Adresse" full><input {...txt('org_address')} /></Field>
            <Field label="« À » (mémorandum et DP)" full hint="ex. DE ONTM – Nom du Directeur Exécutif"><input {...txt('de_name')} /></Field>
            <Field label="« Copie » (DP)" full><input {...txt('daf_name')} /></Field>
          </div>
        </Card>
        <Card title="Documents PDF personnalisables">
          <div className="logo-row">
            <img src={`/api/settings/logo?v=${logoV}`} alt="Logo actuel" />
            {isAdmin && <div className="stack">
              <label className="btn btn-outline"><Upload size={16} /> Changer le logo<input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => uploadLogo(e.target.files?.[0])} /></label>
              <button className="btn btn-ghost btn-sm" onClick={() => api.del('/settings/logo').then(() => setLogoV(Date.now()))}><RotateCcw size={14} /> Logo par défaut</button>
            </div>}
          </div>
          <div className="form-grid">
            <Field label="Couleur principale"><input type="color" value={s.pdf_primary_color} onChange={(e) => set('pdf_primary_color', e.target.value)} disabled={!isAdmin} /></Field>
            <Field label="Texte d'en-tête"><input {...txt('pdf_header_text')} /></Field>
            <Field label="Pied de page" full><input {...txt('pdf_footer_text')} /></Field>
          </div>
        </Card>
        <Card title="Taxes, devises et listes de référence">
          <h4 className="sub-sm">Taxes applicables</h4>
          {s.taxes.map((t: any, i: number) => (
            <div key={i} className="inline-row">
              <input value={t.label} onChange={(e) => set('taxes', s.taxes.map((x: any, j: number) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <input type="number" min={0} max={100} step="any" className="w-small" value={t.rate} onChange={(e) => set('taxes', s.taxes.map((x: any, j: number) => (j === i ? { ...x, rate: Number(e.target.value) } : x)))} /> %
              <button className="icon-btn danger" disabled={s.taxes.length === 1} onClick={() => set('taxes', s.taxes.filter((_: any, j: number) => j !== i))} aria-label="Supprimer"><X size={14} /></button>
            </div>
          ))}
          <button className="btn btn-ghost btn-sm" onClick={() => set('taxes', [...s.taxes, { label: 'Nouvelle taxe', rate: 0 }])}><Plus size={14} /> Ajouter une taxe</button>
          <h4 className="sub-sm">Taux de change (vers MGA)</h4>
          <div className="inline-row">1 EUR = <input type="number" className="w-med" value={s.exchange_rates.EUR} onChange={(e) => set('exchange_rates', { ...s.exchange_rates, EUR: Number(e.target.value) })} /> MGA</div>
          <div className="inline-row">1 USD = <input type="number" className="w-med" value={s.exchange_rates.USD} onChange={(e) => set('exchange_rates', { ...s.exchange_rates, USD: Number(e.target.value) })} /> MGA</div>
          <h4 className="sub-sm">Objectifs (BC)</h4>
          <ListEditor value={s.objectifs} onChange={(v) => set('objectifs', v)} />
          <h4 className="sub-sm">Bailleurs (BC)</h4>
          <ListEditor value={s.bailleurs} onChange={(v) => set('bailleurs', v)} />
        </Card>
        <Card title="Contrôle budgétaire">
          <label className="check"><input type="checkbox" checked={s.budget_control} onChange={(e) => set('budget_control', e.target.checked)} /> Bloquer les validations DAF/DE si le budget disponible est insuffisant (sauf dérogation tracée)</label>
          <Field label="Méthode de calcul du budget disponible">
            <select value={s.budget_method} onChange={(e) => set('budget_method', e.target.value)}>
              <option value="ENGAGE">Prévisionnel − engagé (recommandé)</option><option value="PAYE">Prévisionnel − payé</option>
            </select>
          </Field>
        </Card>
        {isAdmin && (
          <Card title="Circuits de validation">
            <h4 className="sub-sm">Mémorandum</h4><CircuitEditor value={s.circuit_memo} onChange={(v) => set('circuit_memo', v)} />
            <h4 className="sub-sm">Bon de commande</h4><CircuitEditor value={s.circuit_bc} onChange={(v) => set('circuit_bc', v)} />
            <h4 className="sub-sm">Demande de paiement</h4><CircuitEditor value={s.circuit_dp} onChange={(v) => set('circuit_dp', v)} />
            <label className="check"><input type="checkbox" checked={s.skip_rpm_without_procurement} onChange={(e) => set('skip_rpm_without_procurement', e.target.checked)} /> Ignorer l'étape RPM lorsqu'il n'y a pas de passation de marchés</label>
            <Field label="Nombre de proformas obligatoires"><input type="number" min={0} max={10} className="w-small" value={s.required_proformas} onChange={(e) => set('required_proformas', Number(e.target.value))} /></Field>
            <h4 className="sub-sm">Annexes obligatoires de la DP</h4>
            <div className="check-grid">
              {Object.entries(ANNEX_LABELS).filter(([k]) => k !== 'BON_COMMANDE').map(([k, l]) => (
                <label key={k} className="check"><input type="checkbox" checked={s.dp_required_annexes.includes(k)} onChange={() => set('dp_required_annexes', s.dp_required_annexes.includes(k) ? s.dp_required_annexes.filter((x: string) => x !== k) : [...s.dp_required_annexes, k])} /> {l}</label>
              ))}
            </div>
            <p className="muted small">Le bon de commande est toujours exigé lorsqu'un BC existe.</p>
          </Card>
        )}
        {isAdmin && (
          <Card title="Comptes et e-mails">
            <label className="check"><input type="checkbox" checked={s.registration_enabled} onChange={(e) => set('registration_enabled', e.target.checked)} /> Autoriser l'inscription publique (rôle Demandeur)</label>
            <label className="check"><input type="checkbox" checked={s.registration_auto_activate} onChange={(e) => set('registration_auto_activate', e.target.checked)} /> Activer automatiquement les nouveaux comptes</label>
            <h4 className="sub-sm">Rôles autorisés à modifier les dates des documents</h4>
            <div className="check-grid">
              {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                <label key={r} className="check"><input type="checkbox" checked={s.allow_date_edit_roles.includes(r)} onChange={() => set('allow_date_edit_roles', s.allow_date_edit_roles.includes(r) ? s.allow_date_edit_roles.filter((x: string) => x !== r) : [...s.allow_date_edit_roles, r])} /> {ROLE_LABELS[r]}</label>
              ))}
            </div>
            <div className={`alert ${s.smtp_configured ? 'alert-ok' : 'alert-warn'}`}>
              {s.smtp_configured ? 'Serveur SMTP configuré : les e-mails sont envoyés.' : 'SMTP non configuré : les e-mails sont journalisés sans envoi. Renseignez SMTP_HOST, SMTP_USER, SMTP_PASSWORD et MAIL_FROM dans server/.env.'}
            </div>
          </Card>
        )}
      </div>
    </>
  );
}

// =========================== Profil ===========================
export function ProfilePage() {
  const { user } = useAuth();
  const toast = useToast();
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return toast.error('Les mots de passe ne correspondent pas.');
    try { await api.post('/auth/change-password', { current: pw.current, next: pw.next }); toast.success('Mot de passe modifié.'); setPw({ current: '', next: '', confirm: '' }); } catch (err) { toast.error(err); }
  };
  return (
    <>
      <PageHeader title="Mon profil" />
      <div className="settings-grid">
        <Card title="Informations">
          <div className="info-grid">
            <div className="info"><div className="info-label">Nom</div><div className="info-value">{user?.full_name}</div></div>
            <div className="info"><div className="info-label">E-mail</div><div className="info-value">{user?.email}</div></div>
            <div className="info"><div className="info-label">Rôle</div><div className="info-value">{user && ROLE_LABELS[user.role]}</div></div>
            <div className="info"><div className="info-label">Fonction</div><div className="info-value">{user?.job_title ?? '—'}</div></div>
          </div>
        </Card>
        <Card title="Changer mon mot de passe">
          <form className="form-grid one" onSubmit={submit}>
            <Field label="Mot de passe actuel" required><input type="password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></Field>
            <Field label="Nouveau mot de passe" required hint="8 caractères minimum"><input type="password" required minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></Field>
            <Field label="Confirmer" required><input type="password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" /></Field>
            <div><button className="btn btn-primary">Mettre à jour</button></div>
          </form>
        </Card>
      </div>
    </>
  );
}

