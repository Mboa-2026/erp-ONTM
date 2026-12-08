import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Plus, Save, Send, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { beneficiariesTotal, memoItems } from '../lib/calc';
import { money, today } from '../lib/format';
import { BudgetCategory, Detail } from '../lib/types';
import DossierStepper from '../components/DossierStepper';
import BudgetSelect from '../components/BudgetSelect';
import Attachments from '../components/Attachments';
import { Card, ErrorBox, Field, PageHeader, Spinner, StatusBadge } from '../components/ui';

interface Item { designation: string; quantity: number | string; unit_price: number | string }
interface Ben { name: string; amount: number | string; observation: string }
interface Form {
  directeur_id: number | null; objet: string; memo_date: string; category_id: number | null; budget_line_id: number | null;
  description: string; impacts: string; has_procurement: boolean | null; items: Item[]; beneficiaries: Ben[];
}

const emptyForm: Form = {
  directeur_id: null, objet: '', memo_date: today(), category_id: null, budget_line_id: null, description: '', impacts: '',
  has_procurement: null, items: [{ designation: '', quantity: 1, unit_price: 0 }], beneficiaries: [{ name: '', amount: 0, observation: '' }],
};

export default function MemoForm() {
  const { id } = useParams();
  const memoId = id ? Number(id) : null;
  const nav = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<Form>(emptyForm);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [directors, setDirectors] = useState<any[]>([]);
  const [tree, setTree] = useState<BudgetCategory[]>([]);
  const [settings, setSettings] = useState<any>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  const loadDetail = async () => {
    if (!memoId) return;
    const d = await api.get<Detail>(`/memos/${memoId}`);
    setDetail(d);
    return d;
  };

  useEffect(() => {
    (async () => {
      try {
        const [dirs, t, s] = await Promise.all([api.get('/users/directors'), api.get<BudgetCategory[]>('/budget/tree?active=1'), api.get('/settings')]);
        setDirectors(dirs); setTree(t); setSettings(s);
        if (memoId) {
          const d = await loadDetail();
          if (d && !d.actions.canEdit) { nav(`/memos/${memoId}`, { replace: true }); return; }
          const m = d!.doc;
          setForm({
            directeur_id: m.directeur_id, objet: m.objet, memo_date: m.memo_date, budget_line_id: m.budget_line_id,
            category_id: d!.budget?.category ? t.find((c) => c.lines.some((l) => l.id === m.budget_line_id))?.id ?? null : null,
            description: m.description, impacts: m.impacts, has_procurement: m.has_procurement,
            items: m.items.length ? m.items : emptyForm.items, beneficiaries: m.beneficiaries.length ? m.beneficiaries : emptyForm.beneficiaries,
          });
          setStep(Math.min(3, m.wizard_step ?? 1));
        }
      } catch (e: any) { setLoadError(e.message); } finally { setLoading(false); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memoId]);

  const items = useMemo(() => memoItems(form.items), [form.items]);
  const benTotal = useMemo(() => beneficiariesTotal(form.beneficiaries), [form.beneficiaries]);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const canDate = (settings.allow_date_edit_roles ?? []).includes(user?.role);
  const proformas = (detail?.attachments ?? []).filter((a) => a.category === 'PROFORMA').length;
  const requiredProformas = Number(settings.required_proformas ?? 3);

  const validate = (s: number): Record<string, string> => {
    const e: Record<string, string> = {};
    if (s >= 1) {
      if (!form.directeur_id) e.directeur_id = 'Sélectionnez le directeur de rattachement.';
      if (!form.objet.trim()) e.objet = "L'objet est obligatoire.";
      if (!form.budget_line_id) e.budget_line_id = 'Sélectionnez le volet et la ligne budgétaire.';
    }
    if (s >= 2) {
      if (!form.description.trim()) e.description = "La description de l'activité est obligatoire.";
      if (!form.impacts.trim()) e.impacts = 'La pertinence et les impacts attendus sont obligatoires.';
    }
    if (s >= 3) {
      if (form.has_procurement === null) e.has_procurement = 'Répondez à la question (Oui / Non).';
      if (form.has_procurement === true) {
        if (!form.items.some((i) => i.designation.trim() && Number(i.quantity) > 0 && Number(i.unit_price) > 0)) e.items = 'Ajoutez au moins un article complet.';
        if (proformas < requiredProformas) e.proformas = `${requiredProformas} proformas obligatoires (${proformas} jointe(s)).`;
      }
      if (form.has_procurement === false && !form.beneficiaries.some((b) => b.name.trim() && Number(b.amount) > 0)) e.beneficiaries = 'Ajoutez au moins un bénéficiaire avec un montant.';
    }
    return e;
  };

  const payload = (wizard_step: number) => ({
    directeur_id: form.directeur_id, objet: form.objet, memo_date: form.memo_date, budget_line_id: form.budget_line_id,
    description: form.description, impacts: form.impacts, has_procurement: form.has_procurement,
    items: form.items.filter((i) => i.designation.trim() || Number(i.unit_price) > 0),
    beneficiaries: form.beneficiaries.filter((b) => b.name.trim() || Number(b.amount) > 0),
    wizard_step,
  });

  /** Enregistre le brouillon ; retourne l'id du mémorandum. */
  const save = async (wizardStep = step, silent = false): Promise<number> => {
    let mid = memoId;
    if (mid) await api.put(`/memos/${mid}`, payload(wizardStep));
    else {
      const r = await api.post<{ id: number }>('/memos', payload(wizardStep));
      mid = r.id;
      nav(`/memos/${mid}/edit`, { replace: true });
    }
    if (!silent) toast.success('Brouillon enregistré.');
    return mid!;
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(e); } finally { setBusy(false); }
  };

  const next = () => run(async () => {
    const e = validate(step);
    setErrors(e);
    if (Object.keys(e).length) { toast.error('Complétez les champs obligatoires avant de continuer.'); return; }
    await save(step + 1, true);
    setStep(step + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const submit = () => run(async () => {
    const e = validate(3);
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error('Le formulaire est incomplet.');
      if (e.directeur_id || e.objet || e.budget_line_id) setStep(1);
      else if (e.description || e.impacts) setStep(2);
      return;
    }
    const mid = await save(3, true);
    await api.post(`/workflow/memos/${mid}/submit`);
    toast.success('Mémorandum soumis au directeur de rattachement.');
    nav(`/memos/${mid}`);
  });

  const goStep = (s: number) => {
    if (s < step) return setStep(s);
    const e = validate(s - 1);
    setErrors(e);
    if (Object.keys(e).length) return toast.error("Terminez l'étape en cours avant de passer à la suivante.");
    run(async () => { await save(s, true); setStep(s); });
  };

  if (loading) return <Spinner />;
  if (loadError) return <ErrorBox>{loadError}</ErrorBox>;

  const updItem = (i: number, k: keyof Item, v: string) => set('items', form.items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const updBen = (i: number, k: keyof Ben, v: string) => set('beneficiaries', form.beneficiaries.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  return (
    <>
      <PageHeader
        back="/memos"
        title={detail?.doc.number ? `Mémorandum ${detail.doc.number}` : memoId ? 'Mémorandum (brouillon)' : 'Nouveau mémorandum'}
        subtitle={detail && <StatusBadge status={detail.doc.status} label={detail.status_label} />}
      />
      {detail && ['RETOURNE', 'REFUSE'].includes(detail.doc.status) && (
        <div className="alert alert-warn">
          <strong>Correction demandée :</strong> {detail.validations.filter((v) => v.decision !== 'VALIDE').slice(-1)[0]?.observation}
        </div>
      )}
      <DossierStepper current={step as 1 | 2 | 3} onStep={goStep} memo={{ id: memoId ?? undefined, status: detail?.doc.status, has_procurement: form.has_procurement }} />

      {step === 1 && (
        <Card title="I. Mémorandum — Étape 1 sur 3 : Informations générales">
          <div className="form-grid">
            <Field label="Demandeur"><input value={detail?.requester?.full_name ?? user?.full_name ?? ''} readOnly className="readonly" /></Field>
            <Field label="À"><input value={settings.de_name ?? ''} readOnly className="readonly" /></Field>
            <Field label="Directeur de rattachement" required error={errors.directeur_id}>
              <select value={form.directeur_id ?? ''} onChange={(e) => set('directeur_id', e.target.value ? Number(e.target.value) : null)}>
                <option value="">— Sélectionner —</option>
                {directors.map((d) => <option key={d.id} value={d.id}>{d.full_name}{d.job_title ? ` – ${d.job_title}` : ''}</option>)}
              </select>
            </Field>
            <Field label="Date" hint={canDate ? 'Modifiable selon vos droits' : 'Date de création (automatique)'}>
              <input type="date" value={form.memo_date} readOnly={!canDate} className={canDate ? '' : 'readonly'} onChange={(e) => set('memo_date', e.target.value)} />
            </Field>
            <Field label="Objet" required full error={errors.objet}>
              <input value={form.objet} maxLength={1000} onChange={(e) => set('objet', e.target.value)} placeholder="Objet du mémorandum" />
            </Field>
            <BudgetSelect tree={tree} lineId={form.budget_line_id} categoryId={form.category_id} error={errors.budget_line_id}
              onChange={(c, l) => setForm((f) => ({ ...f, category_id: c, budget_line_id: l }))} />
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card title="I. Mémorandum — Étape 2 sur 3 : Description de l'activité">
          <div className="form-grid">
            <Field label="Description de l'activité" required full error={errors.description}>
              <textarea rows={7} value={form.description} onChange={(e) => set('description', e.target.value)} />
            </Field>
            <Field label="Pertinence et impacts attendus" required full error={errors.impacts}>
              <textarea rows={7} value={form.impacts} onChange={(e) => set('impacts', e.target.value)} />
            </Field>
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card title="I. Mémorandum — Étape 3 sur 3 : Passation de marchés">
          <div className={`question ${errors.has_procurement ? 'has-error' : ''}`}>
            <div className="field-label">Avez-vous une passation de marchés à effectuer ? <span className="req">*</span></div>
            <div className="radio-row">
              <label className={`radio-card ${form.has_procurement === true ? 'selected' : ''}`}>
                <input type="radio" checked={form.has_procurement === true} onChange={() => set('has_procurement', true)} /> Oui
              </label>
              <label className={`radio-card ${form.has_procurement === false ? 'selected' : ''}`}>
                <input type="radio" checked={form.has_procurement === false} onChange={() => set('has_procurement', false)} /> Non
              </label>
            </div>
            {errors.has_procurement && <div className="field-error">{errors.has_procurement}</div>}
          </div>

          {form.has_procurement === true && (
            <>
              <h3 className="sub">Articles</h3>
              <div className="table-scroll">
                <table className="table edit-table">
                  <thead><tr><th>Désignation</th><th className="t-right w-qty">Quantité</th><th className="t-right w-money">Prix unitaire (MGA)</th><th className="t-right w-money">Montant total</th><th /></tr></thead>
                  <tbody>
                    {form.items.map((it, i) => (
                      <tr key={i}>
                        <td data-label="Désignation"><input value={it.designation} onChange={(e) => updItem(i, 'designation', e.target.value)} placeholder="Désignation" /></td>
                        <td data-label="Quantité"><input type="number" min={0} step="any" className="t-right" value={it.quantity} onChange={(e) => updItem(i, 'quantity', e.target.value)} /></td>
                        <td data-label="Prix unitaire"><input type="number" min={0} step="any" className="t-right" value={it.unit_price} onChange={(e) => updItem(i, 'unit_price', e.target.value)} /></td>
                        <td data-label="Montant" className="t-right strong">{money(items.rows[i]?.total)}</td>
                        <td><button type="button" className="icon-btn danger" aria-label="Supprimer la ligne" disabled={form.items.length === 1} onClick={() => set('items', form.items.filter((_, j) => j !== i))}><Trash2 size={16} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td colSpan={3} className="t-right">Montant total de la commande</td><td className="t-right total">{money(items.total)}</td><td /></tr></tfoot>
                </table>
              </div>
              {errors.items && <div className="field-error">{errors.items}</div>}
              <button type="button" className="btn btn-ghost" onClick={() => set('items', [...form.items, { designation: '', quantity: 1, unit_price: 0 }])}><Plus size={16} /> Ajouter une ligne</button>

              <h3 className="sub">Proformas ({proformas}/{requiredProformas} obligatoires)</h3>
              {memoId && detail ? (
                <Attachments type="memos" docId={memoId} items={detail.attachments} canEdit categories={['PROFORMA', 'JUSTIFICATIF', 'AUTRE']} defaultCategory="PROFORMA" onChange={loadDetail} />
              ) : <p className="muted">Enregistrez le brouillon pour joindre les proformas.</p>}
              {errors.proformas && <div className="field-error">{errors.proformas}</div>}
            </>
          )}

          {form.has_procurement === false && (
            <>
              <h3 className="sub">Liste des bénéficiaires</h3>
              <div className="table-scroll">
                <table className="table edit-table">
                  <thead><tr><th>Nom du bénéficiaire</th><th className="t-right w-money">Montant attribué (MGA)</th><th>Observation</th><th /></tr></thead>
                  <tbody>
                    {form.beneficiaries.map((b, i) => (
                      <tr key={i}>
                        <td data-label="Bénéficiaire"><input value={b.name} onChange={(e) => updBen(i, 'name', e.target.value)} placeholder="Nom" /></td>
                        <td data-label="Montant"><input type="number" min={0} step="any" className="t-right" value={b.amount} onChange={(e) => updBen(i, 'amount', e.target.value)} /></td>
                        <td data-label="Observation"><input value={b.observation} onChange={(e) => updBen(i, 'observation', e.target.value)} placeholder="Si nécessaire" /></td>
                        <td><button type="button" className="icon-btn danger" aria-label="Supprimer" disabled={form.beneficiaries.length === 1} onClick={() => set('beneficiaries', form.beneficiaries.filter((_, j) => j !== i))}><Trash2 size={16} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td className="t-right">Montant total des bénéficiaires</td><td className="t-right total">{money(benTotal)}</td><td colSpan={2} /></tr></tfoot>
                </table>
              </div>
              {errors.beneficiaries && <div className="field-error">{errors.beneficiaries}</div>}
              <button type="button" className="btn btn-ghost" onClick={() => set('beneficiaries', [...form.beneficiaries, { name: '', amount: 0, observation: '' }])}><Plus size={16} /> Ajouter un bénéficiaire</button>
              {memoId && detail && (
                <>
                  <h3 className="sub">Pièces justificatives (facultatif)</h3>
                  <Attachments type="memos" docId={memoId} items={detail.attachments} canEdit categories={['JUSTIFICATIF', 'AUTRE']} onChange={loadDetail} />
                </>
              )}
            </>
          )}
        </Card>
      )}

      <div className="wizard-bar">
        <button className="btn btn-ghost" disabled={step === 1 || busy} onClick={() => setStep(step - 1)}><ArrowLeft size={16} /> Précédent</button>
        <div className="spacer" />
        <button className="btn btn-outline" disabled={busy} onClick={() => run(async () => { await save(step); })}><Save size={16} /> Enregistrer comme brouillon</button>
        {step < 3 ? (
          <button className="btn btn-primary" disabled={busy} onClick={next}>Suivant <ArrowRight size={16} /></button>
        ) : (
          <button className="btn btn-primary" disabled={busy} onClick={submit}><Send size={16} /> Soumettre</button>
        )}
      </div>
    </>
  );
}
