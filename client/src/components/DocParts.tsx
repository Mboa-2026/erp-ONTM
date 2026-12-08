import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Printer, Download, Pencil, Send, RotateCcw, Banknote, Trash2, ShieldAlert, AlertTriangle } from 'lucide-react';
import { api, openProtected } from '../lib/api';
import { Detail } from '../lib/types';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { ROLE_LABELS } from '../lib/constants';
import { fdatetime, money } from '../lib/format';
import { Card, Field, Modal } from './ui';

const PATH = { MEMO: 'memos', BC: 'bcs', DP: 'dps' } as const;

export function DocActions({ detail, onChange }: { detail: Detail; onChange: () => void }) {
  const toast = useToast();
  const nav = useNavigate();
  const p = PATH[detail.type];
  const a = detail.actions;
  const id = detail.doc.id;
  const [reopen, setReopen] = useState(false);
  const [pay, setPay] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const name = detail.doc.number ?? `${p}-brouillon-${id}`;

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try { await fn(); toast.success(msg); onChange(); } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  return (
    <>
      <button className="btn btn-outline" onClick={() => openProtected(`/pdf/${p}/${id}`).catch(toast.error)}><Printer size={16} /> Imprimer</button>
      <button className="btn btn-outline" onClick={() => openProtected(`/pdf/${p}/${id}?download=1`, { download: true, filename: `${name}.pdf` }).catch(toast.error)}><Download size={16} /> PDF</button>
      {a.canEdit && <button className="btn btn-outline" onClick={() => nav(`/${p}/${id}/edit`)}><Pencil size={16} /> Modifier</button>}
      {a.canSubmit && (
        <button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.post(`/workflow/${p}/${id}/submit`), 'Document soumis au circuit de validation.')}>
          <Send size={16} /> {detail.doc.status === 'BROUILLON' ? 'Soumettre' : 'Soumettre à nouveau'}
        </button>
      )}
      {a.canMarkPaid && <button className="btn btn-primary" onClick={() => setPay(true)}><Banknote size={16} /> Marquer payée</button>}
      {a.canReopen && <button className="btn btn-ghost" onClick={() => setReopen(true)}><RotateCcw size={16} /> Rouvrir</button>}
      {a.canDelete && (
        <button className="btn btn-ghost danger" onClick={() => window.confirm('Supprimer définitivement ce brouillon ?') && run(async () => { await api.del(`/${p}/${id}`); nav(`/${p}`); }, 'Brouillon supprimé.')}>
          <Trash2 size={16} />
        </button>
      )}
      {reopen && (
        <Modal title="Réouverture pour correction" onClose={() => setReopen(false)}
          footer={<><button className="btn btn-ghost" onClick={() => setReopen(false)}>Annuler</button>
            <button className="btn btn-primary" disabled={busy || reason.trim().length < 5} onClick={() => run(() => api.post(`/workflow/${p}/${id}/reopen`, { reason }), 'Document rouvert.').then(() => setReopen(false))}>Confirmer</button></>}>
          <p className="muted">La réouverture renvoie le document au demandeur. Elle est tracée dans le journal d'audit{detail.type === 'DP' ? " et annule l'engagement budgétaire correspondant" : ''}.</p>
          <Field label="Motif de réouverture" required full><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </Modal>
      )}
      {pay && (
        <Modal title="Enregistrer le paiement" onClose={() => setPay(false)}
          footer={<><button className="btn btn-ghost" onClick={() => setPay(false)}>Annuler</button>
            <button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.post(`/dps/${id}/pay`, { reference: reason }), 'Paiement enregistré.').then(() => setPay(false))}>Confirmer le paiement</button></>}>
          <p>Montant : <strong>{money(detail.doc.montant_total)}</strong></p>
          <Field label="Référence du paiement (chèque, virement…)" full><input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </Modal>
      )}
    </>
  );
}

/** Formulaire de décision pour l'intervenant de l'étape en cours. */
export function ValidationPanel({ detail, onDone }: { detail: Detail; onDone: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const [decision, setDecision] = useState<'VALIDE' | 'REFUSE' | 'RETOUR'>('VALIDE');
  const [observation, setObservation] = useState('');
  const [derogation, setDerogation] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!detail.actions.canDecide || !user) return null;
  const f = detail.financial;
  const role = detail.actions.stepRole!;
  const needsDerog = !!f && (role === 'DAF' || role === 'DE') && ((f.budget_insufficient && f.control) || f.amount_exceeded);
  const isLast = detail.circuit.length - 1 === detail.doc.current_step;

  const submit = async () => {
    if (decision !== 'VALIDE' && !observation.trim()) return toast.error('Le motif est obligatoire en cas de refus ou de retour.');
    setBusy(true);
    try {
      await api.post(`/workflow/${PATH[detail.type]}/${detail.doc.id}/decision`, { decision, observation, derogation: needsDerog && derogation });
      toast.success('Décision enregistrée.');
      onDone();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  return (
    <Card title={role === 'DE' && isLast ? 'Approbation du Directeur Exécutif' : `Validation – ${ROLE_LABELS[role]}`} className="validation-card">
      <div className="grid-2">
        <div className="info"><div className="info-label">{role === 'DAF' ? 'Responsable DAF' : role === 'DE' ? 'Directeur Exécutif' : 'Intervenant'}</div><div className="info-value">{user.full_name}</div></div>
        <div className="info"><div className="info-label">Date et heure</div><div className="info-value">{fdatetime(new Date().toISOString())} <span className="muted small">(enregistrée automatiquement)</span></div></div>
      </div>
      {f && (role === 'DAF' || role === 'DE') && (
        <div className="fin-box">
          <div className="fin-title">Contrôle financier et budgétaire</div>
          <div className="grid-3">
            <div><span className="muted small">Code budgétaire</span><div>{f.budget ? `${f.budget.code}` : '—'}</div></div>
            <div><span className="muted small">Montant (MGA)</span><div><strong>{money(f.amount_mga)}</strong></div></div>
            <div><span className="muted small">Budget disponible</span><div className={f.budget_insufficient ? 'text-danger' : 'text-ok'}>{f.budget ? money(f.budget.disponible) : '—'}</div></div>
            {f.budget && <><div><span className="muted small">Prévisionnel</span><div>{money(f.budget.previsionnel)}</div></div>
              <div><span className="muted small">Engagé</span><div>{money(f.budget.engage)}</div></div>
              <div><span className="muted small">Payé</span><div>{money(f.budget.paye)}</div></div></>}
          </div>
          {f.issues.map((i) => <div key={i} className="alert alert-warn"><AlertTriangle size={16} /> {i}</div>)}
          {!f.control && <div className="muted small">Contrôle budgétaire désactivé dans les paramètres.</div>}
        </div>
      )}
      <div className="decision-row" role="radiogroup" aria-label="Décision">
        {([['VALIDE', role === 'DE' && isLast ? 'Approuver' : 'Valider'], ['REFUSE', 'Refuser'], ['RETOUR', 'Retourner au demandeur']] as const).map(([v, l]) => (
          <label key={v} className={`decision decision-${v} ${decision === v ? 'selected' : ''}`}>
            <input type="radio" name="decision" checked={decision === v} onChange={() => setDecision(v)} /> {l}
          </label>
        ))}
      </div>
      {needsDerog && decision === 'VALIDE' && (
        <label className="check derog-check">
          <input type="checkbox" checked={derogation} onChange={(e) => setDerogation(e.target.checked)} />
          <ShieldAlert size={16} /> Accorder une dérogation (motif obligatoire, tracée dans le journal d'audit)
        </label>
      )}
      <Field label={role === 'DAF' ? 'Observations financières et budgétaires' : 'Observations'} required={decision !== 'VALIDE' || (needsDerog && derogation)} full>
        <textarea rows={3} value={observation} onChange={(e) => setObservation(e.target.value)} placeholder={decision === 'VALIDE' ? 'Facultatif' : 'Motif du refus / de la correction demandée'} />
      </Field>
      <div className="right">
        <button className="btn btn-primary" disabled={busy || (needsDerog && decision === 'VALIDE' && !derogation)} onClick={submit}>
          <Send size={16} /> Soumettre la décision
        </button>
      </div>
    </Card>
  );
}

const ACTION_LABELS: Record<string, string> = {
  MEMO_CREATION: 'Création', MEMO_MODIFICATION: 'Modification', BC_CREATION: 'Création', BC_MODIFICATION: 'Modification', DP_MODIFICATION: 'Modification',
  CREATION_AUTO_BC: 'Généré automatiquement', CREATION_AUTO_DP: 'Générée automatiquement', SOUMISSION: 'Soumission', RESOUMISSION: 'Nouvelle soumission',
  DECISION_VALIDE: 'Validation', DECISION_REFUSE: 'Refus', DECISION_RETOUR: 'Retour au demandeur', DEROGATION: 'Dérogation accordée', REOUVERTURE: 'Réouverture',
  PIECE_AJOUT: 'Pièce jointe ajoutée', PIECE_SUPPRESSION: 'Pièce jointe supprimée', IMPRESSION_PDF: 'Impression / PDF', PAIEMENT: 'Paiement enregistré', DP_MONTANT_MODIFIE: 'Montant modifié',
};

function summarize(d: any): string {
  if (!d || typeof d !== 'object') return '';
  if (d.fichier) return d.fichier;
  if (d.motif) return `Motif : ${d.motif}`;
  if (d.observation) return d.observation;
  const keys = Object.keys(d).filter((k) => d[k] && typeof d[k] === 'object' && 'apres' in d[k]);
  if (keys.length) return `Champs modifiés : ${keys.join(', ')}`;
  if (d.number) return d.number;
  return '';
}

export function HistoryPanel({ audit }: { audit: any[] }) {
  return (
    <ul className="history">
      {audit.map((h) => (
        <li key={h.id}>
          <div className="history-dot" />
          <div>
            <div><strong>{ACTION_LABELS[h.action] ?? h.action}</strong> <span className="muted">par {h.full_name ?? 'système'}</span></div>
            <div className="muted small">{fdatetime(h.created_at)}{summarize(h.details) && ` · ${summarize(h.details)}`}</div>
          </div>
        </li>
      ))}
      {audit.length === 0 && <li className="muted">Aucun historique.</li>}
    </ul>
  );
}
