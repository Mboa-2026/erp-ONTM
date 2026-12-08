import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save, Send, ShieldAlert, CheckSquare, Square } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { useFetch } from '../lib/useFetch';
import { paymentCalc } from '../lib/calc';
import { fdate, money } from '../lib/format';
import { ANNEX_FILE_CATEGORY, ANNEX_LABELS, PAYMENT_MODES } from '../lib/constants';
import { Detail, Supplier } from '../lib/types';
import DocShell from '../components/DocShell';
import DossierStepper from '../components/DossierStepper';
import Attachments from '../components/Attachments';
import { Card, ErrorBox, Field, Info, PageHeader, Spinner, StatusBadge } from '../components/ui';

function PaymentTable({ total, acompte, reste, pctA, pctR }: { total: number; acompte: number; reste: number; pctA: number; pctR: number }) {
  return (
    <div className="pay-grid">
      <div className="pay-tile"><span>Montant total de la prestation</span><strong>{money(total)}</strong><em>{total > 0 ? '100,00 %' : '0,00 %'}</em></div>
      <div className="pay-tile"><span>Acompte déjà payé</span><strong>{money(acompte)}</strong><em>{pctA.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} %</em></div>
      <div className="pay-tile accent"><span>Reste à payer</span><strong>{money(reste)}</strong><em>{pctR.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} %</em></div>
      <div className="pay-bar" aria-hidden="true"><div style={{ width: `${Math.min(100, pctA)}%` }} /></div>
    </div>
  );
}

const Check = ({ on, label }: { on: boolean; label: string }) => (
  <span className={`check-ro ${on ? 'on' : ''}`}>{on ? <CheckSquare size={16} /> : <Square size={16} />} {label}</span>
);

function CommonInfo({ d }: { d: Detail }) {
  const x = d.doc;
  return (
    <div className="info-grid">
      <Info label="De">{d.requester?.full_name}</Info>
      <Info label="À">{x.to_label}</Info>
      <Info label="Copie">{x.copy_label}</Info>
      <Info label="Date">{fdate(x.dp_date)}</Info>
      <Info label="Numéro du mémorandum"><Link to={`/memos/${d.memo.id}`}>{d.memo.number}</Link></Info>
      <Info label="Numéro du BC">{d.po ? <Link to={`/bcs/${d.po.id}`}>{d.po.number}</Link> : 'Sans BC (liste de bénéficiaires)'}</Info>
      <Info label="Numéro de la DP">{x.number ?? 'Généré automatiquement à la soumission'}</Info>
      <Info label="Volet budgétaire">{d.budget?.category}</Info>
      <Info label="Code budgétaire" full><span className="code">{d.budget?.code}</span> {d.budget?.label}</Info>
      <Info label="Objet" full>{x.objet}</Info>
    </div>
  );
}

export function DpView() {
  const { id } = useParams();
  const { data: d, error, reload } = useFetch<Detail>(`/dps/${id}`);
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!d) return <Spinner />;
  const x = d.doc;
  const p = d.payment;
  return (
    <DocShell detail={d} reload={reload}>
      {x.status === 'BROUILLON' && d.actions.canEdit && (
        <div className="alert alert-info">Demande générée automatiquement. <Link to={`/dps/${x.id}/edit`}>Complétez les annexes et le mode de paiement</Link> puis soumettez-la.</div>
      )}
      <Card title="Informations générales"><CommonInfo d={d} /></Card>
      <Card title="Prestataire et paiements">
        <div className="info-grid">
          <Info label="Prestataire">{d.supplier?.raison_sociale ?? x.ordre_de}</Info>
          <Info label="Montant autorisé">{money(x.authorized_amount)}{x.currency_source !== 'MGA' && <span className="muted small"> (BC en {x.currency_source}, taux {x.exchange_rate})</span>}</Info>
          {x.amount_change_reason && <Info label="Justification de modification du montant" full>{x.amount_change_reason}</Info>}
        </div>
        <PaymentTable total={p.montant_total} acompte={p.acompte_paye} reste={p.reste_a_payer} pctA={p.pct_acompte} pctR={p.pct_reste} />
        {(x.derogation_amount || x.derogation_budget) && (
          <div className="alert alert-warn"><ShieldAlert size={16} /> Dérogation {x.derogation_amount && '(dépassement du montant autorisé) '}{x.derogation_budget && '(budget insuffisant) '}accordée par {d.derogation_user?.full_name} : {x.derogation_reason}</div>
        )}
      </Card>
      <Card title="Documents annexes à la demande de paiement">
        <div className="check-grid">{Object.entries(ANNEX_LABELS).map(([k, l]) => <Check key={k} on={(x.annexes ?? []).includes(k)} label={l} />)}</div>
        {d.memo_attachments.length > 0 && <><h4 className="sub-sm">Pièces du mémorandum</h4><Attachments type="memos" docId={d.memo.id} items={d.memo_attachments} canEdit={false} onChange={reload} compact /></>}
        <h4 className="sub-sm">Pièces de la demande de paiement</h4>
        <Attachments type="dps" docId={x.id} items={d.attachments} canEdit={d.actions.canEdit} onChange={reload} />
      </Card>
      <Card title="Mode de paiement">
        <div className="check-grid">{Object.entries(PAYMENT_MODES).map(([k, l]) => <Check key={k} on={(x.payment_modes ?? []).includes(k)} label={l} />)}</div>
        <div className="info-grid">
          <Info label="À l'ordre de">{x.ordre_de}</Info>
          <Info label="Référence du paiement">{x.payment_reference}</Info>
          <Info label="Observation" full>{x.observation}</Info>
          {x.paid_at && <Info label="Payée le">{fdate(x.paid_at)}</Info>}
        </div>
      </Card>
    </DocShell>
  );
}

export function DpForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const { data: d, error, reload } = useFetch<Detail>(`/dps/${id}`);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [settings, setSettings] = useState<any>({});
  const [f, setF] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([api.get('/suppliers?active=1'), api.get('/settings')]).then(([s, st]) => { setSuppliers(s); setSettings(st); }).catch(toast.error);
  }, [toast]);
  useEffect(() => {
    if (!d) return;
    if (!d.actions.canEdit) { nav(`/dps/${id}`, { replace: true }); return; }
    const x = d.doc;
    setF({
      dp_date: x.dp_date, supplier_id: x.supplier_id, montant_total: x.montant_total, acompte_paye: x.acompte_paye, annexes: x.annexes ?? [],
      payment_modes: x.payment_modes ?? [], ordre_de: x.ordre_de ?? '', payment_reference: x.payment_reference ?? '', observation: x.observation ?? '',
      amount_change_reason: x.amount_change_reason ?? '',
    });
  }, [d, id, nav]);

  const p = useMemo(() => (f ? paymentCalc(f.montant_total, f.acompte_paye) : null), [f]);
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!d || !f || !p) return <Spinner />;
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const toggle = (k: 'annexes' | 'payment_modes', v: string) => set(k, f[k].includes(v) ? f[k].filter((x: string) => x !== v) : [...f[k], v]);
  const required: string[] = [...(settings.dp_required_annexes ?? []), ...(d.po ? ['BON_COMMANDE'] : [])];
  const changed = Math.abs(Number(f.montant_total) - Number(d.doc.authorized_amount)) > 0.5;
  const exceeds = Number(f.montant_total) > Number(d.doc.authorized_amount) + 0.5;
  const canDate = (settings.allow_date_edit_roles ?? []).includes(user?.role);
  const fileCount = (cat: string) => d.attachments.filter((a) => a.category === cat).length + (cat === 'PROFORMA' ? d.memo_attachments.filter((a) => a.category === 'PROFORMA').length : 0);

  const save = async (silent = false) => {
    await api.put(`/dps/${id}`, { ...f, montant_total: Number(f.montant_total), acompte_paye: Number(f.acompte_paye) });
    if (!silent) toast.success('Demande de paiement enregistrée.');
  };
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast.error(e); } finally { setBusy(false); } };
  const submit = () => run(async () => {
    const missing = required.filter((r) => !f.annexes.includes(r));
    if (missing.length) throw new Error(`Annexes obligatoires à cocher : ${missing.map((m) => ANNEX_LABELS[m]).join(', ')}.`);
    const noFile = f.annexes.filter((a: string) => ANNEX_FILE_CATEGORY[a] && fileCount(ANNEX_FILE_CATEGORY[a]) === 0);
    if (noFile.length) throw new Error(`Joignez le(s) document(s) : ${noFile.map((m: string) => ANNEX_LABELS[m]).join(', ')}.`);
    if (!f.payment_modes.length) throw new Error('Sélectionnez au moins un mode de paiement.');
    if (!f.ordre_de.trim()) throw new Error("Renseignez « À l'ordre de ».");
    if (p.invalid) throw new Error("L'acompte ne peut pas dépasser le montant total.");
    if (changed && !f.amount_change_reason.trim()) throw new Error('Justifiez la modification du montant.');
    await save(true);
    await api.post(`/workflow/dps/${id}/submit`);
    toast.success('Demande de paiement soumise.');
    nav(`/dps/${id}`);
  });

  return (
    <>
      <PageHeader back={`/dps/${id}`} title={`Demande de paiement ${d.doc.number ?? '(à compléter)'}`} subtitle={<StatusBadge status={d.doc.status} label={d.status_label} />} />
      <DossierStepper current={5} memo={d.memo} po={d.po ? { id: d.po.id, status: 'APPROUVE' } : null} dp={{ id: d.doc.id, status: d.doc.status }} />
      <Card title="III. Demande de paiement — Informations générales">
        <p className="muted small">Informations reprises automatiquement du mémorandum{d.po ? ' et du bon de commande' : ''}.</p>
        <CommonInfo d={d} />
        <div className="form-grid">
          <Field label="Date"><input type="date" value={f.dp_date} readOnly={!canDate} className={canDate ? '' : 'readonly'} onChange={(e) => set('dp_date', e.target.value)} /></Field>
          <Field label="Prestataire" hint={d.po ? 'Repris du bon de commande' : 'Sélectionné parmi les fournisseurs enregistrés (facultatif)'}>
            <select value={f.supplier_id ?? ''} disabled={!!d.po} onChange={(e) => set('supplier_id', e.target.value ? Number(e.target.value) : null)}>
              <option value="">— Aucun / bénéficiaires —</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.raison_sociale}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card title="Section des paiements (MGA)">
        <div className="form-grid">
          <Field label="Montant total de la prestation (MGA)" required hint={`Montant autorisé : ${money(d.doc.authorized_amount)}`}>
            <input type="number" min={0} step="1" value={f.montant_total} onChange={(e) => set('montant_total', e.target.value)} />
          </Field>
          <Field label="Acompte déjà payé (MGA)" error={p.invalid ? "L'acompte est supérieur au montant total." : undefined}>
            <input type="number" min={0} step="1" value={f.acompte_paye} onChange={(e) => set('acompte_paye', e.target.value)} />
          </Field>
          {changed && (
            <Field label="Justification de la modification du montant" required full hint="Toute modification par rapport au montant autorisé est contrôlée et tracée.">
              <textarea rows={2} value={f.amount_change_reason} onChange={(e) => set('amount_change_reason', e.target.value)} />
            </Field>
          )}
        </div>
        {exceeds && <div className="alert alert-warn"><ShieldAlert size={16} /> Le montant dépasse le montant autorisé : une dérogation de la DAF sera nécessaire.</div>}
        <PaymentTable total={p.total} acompte={p.acompte} reste={p.reste} pctA={p.pct_acompte} pctR={p.pct_reste} />
      </Card>

      <Card title="Documents annexes à la demande de paiement">
        <div className="annex-list">
          {Object.entries(ANNEX_LABELS).map(([k, l]) => {
            const cat = ANNEX_FILE_CATEGORY[k];
            const n = cat ? fileCount(cat) : null;
            return (
              <label key={k} className="check annex">
                <input type="checkbox" checked={f.annexes.includes(k)} onChange={() => toggle('annexes', k)} />
                <span>{l}{required.includes(k) && <span className="req"> *</span>}</span>
                {cat ? <span className={`pill ${n ? 'pill-ok' : f.annexes.includes(k) ? 'pill-warn' : ''}`}>{n} fichier(s)</span> : <span className="pill pill-ok">Document du système</span>}
              </label>
            );
          })}
        </div>
        <Attachments type="dps" docId={d.doc.id} items={d.attachments} canEdit categories={['FACTURE', 'CONTRAT', 'BL', 'PROFORMA', 'JUSTIFICATIF', 'AUTRE']} defaultCategory="FACTURE" onChange={reload} />
      </Card>

      <Card title="Mode de paiement">
        <div className="check-grid">
          {Object.entries(PAYMENT_MODES).map(([k, l]) => (
            <label key={k} className="check"><input type="checkbox" checked={f.payment_modes.includes(k)} onChange={() => toggle('payment_modes', k)} /> {l}</label>
          ))}
        </div>
        <div className="form-grid">
          <Field label="À l'ordre de" required><input value={f.ordre_de} onChange={(e) => set('ordre_de', e.target.value)} /></Field>
          <Field label="Référence du paiement (si disponible)"><input value={f.payment_reference} onChange={(e) => set('payment_reference', e.target.value)} /></Field>
          <Field label="Observation" full><textarea rows={2} value={f.observation} onChange={(e) => set('observation', e.target.value)} /></Field>
        </div>
      </Card>

      <div className="wizard-bar">
        <button className="btn btn-ghost" onClick={() => nav(`/dps/${id}`)}>Annuler</button>
        <div className="spacer" />
        <button className="btn btn-outline" disabled={busy} onClick={() => run(() => save())}><Save size={16} /> Enregistrer comme brouillon</button>
        <button className="btn btn-primary" disabled={busy} onClick={submit}><Send size={16} /> Soumettre</button>
      </div>
    </>
  );
}
