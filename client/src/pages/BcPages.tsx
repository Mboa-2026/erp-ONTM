import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Save, Send, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { useFetch } from '../lib/useFetch';
import { poCalc } from '../lib/calc';
import { fdate, money } from '../lib/format';
import { Detail, Supplier } from '../lib/types';
import DocShell from '../components/DocShell';
import DossierStepper from '../components/DossierStepper';
import Attachments from '../components/Attachments';
import { Card, ErrorBox, Field, Info, PageHeader, Spinner, StatusBadge } from '../components/ui';

function SupplierCard({ s }: { s: Supplier | null | undefined }) {
  if (!s) return <p className="muted">Aucun fournisseur sélectionné.</p>;
  return (
    <div className="info-grid">
      <Info label="Raison sociale">{s.raison_sociale}</Info>
      <Info label="Contact">{s.contact_name}</Info>
      <Info label="Adresse">{s.address}</Info>
      <Info label="Téléphone">{s.phone}</Info>
      <Info label="E-mail">{s.email}</Info>
      <Info label="NIF / STAT">{[s.nif, s.stat].filter(Boolean).join(' / ')}</Info>
      {s.bank_details !== undefined && <Info label="Coordonnées bancaires" full>{s.bank_details}</Info>}
    </div>
  );
}

function Totals({ c, currency, taxRate }: { c: ReturnType<typeof poCalc> | any; currency: string; taxRate: number }) {
  return (
    <div className="totals">
      <div><span>Sous-total (net)</span><strong>{money(c.subtotal, currency)}</strong></div>
      <div><span>Remises</span><span>− {money(c.discount_total, currency)}</span></div>
      <div><span>Taxes ({taxRate} %)</span><span>{money(c.tax_amount, currency)}</span></div>
      <div><span>Autres frais</span><span>{money(c.other_fees, currency)}</span></div>
      <div className="grand"><span>Total TTC</span><strong>{money(c.total_ttc, currency)}</strong></div>
      <div><span>Acompte</span><span>{money(c.acompte, currency)}</span></div>
      <div className="grand"><span>Solde restant à payer</span><strong>{money(c.solde, currency)}</strong></div>
    </div>
  );
}

export function BcView() {
  const { id } = useParams();
  const { data: d, error, reload } = useFetch<Detail>(`/bcs/${id}`);
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!d) return <Spinner />;
  const b = d.doc;
  return (
    <DocShell detail={d} reload={reload}>
      {b.status === 'BROUILLON' && d.actions.canEdit && (
        <div className="alert alert-info">Bon de commande généré automatiquement depuis le mémorandum {d.memo.number}. <Link to={`/bcs/${b.id}/edit`}>Complétez-le</Link> (fournisseur, taxe…) puis soumettez-le.</div>
      )}
      <Card title="Informations générales">
        <div className="info-grid">
          <Info label="Préparateur">{d.preparer?.full_name}</Info>
          <Info label="Directeur de rattachement">{d.directeur?.full_name}</Info>
          <Info label="Mémorandum d'origine"><Link to={`/memos/${d.memo.id}`}>{d.memo.number}</Link></Info>
          <Info label="Date">{fdate(b.po_date)}</Info>
          <Info label="N° proforma">{b.proforma_number}</Info>
          <Info label="Devise">{b.currency}</Info>
          <Info label="Objectif">{b.objectif}</Info>
          <Info label="Bailleur">{b.bailleur}</Info>
          <Info label="Taxe applicable">{b.tax_label ? `${b.tax_label} (${b.tax_rate} %)` : `${b.tax_rate} %`}</Info>
          <Info label="BC remplacé">{d.replaced ? <Link to={`/bcs/${d.replaced.id}`}>{d.replaced.number}</Link> : null}</Info>
          <Info label="Code budgétaire"><span className="code">{d.budget?.code}</span> {d.budget?.label}</Info>
          <Info label="Objet" full>{b.objet}</Info>
        </div>
      </Card>
      <Card title="Fournisseur / prestataire"><SupplierCard s={d.supplier} /></Card>
      <Card title="Articles">
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>Désignation</th><th className="t-right">Qté</th><th className="t-right">PU</th><th className="t-right">Remise %</th><th className="t-right">Montant brut</th><th className="t-right">Remise</th><th className="t-right">Montant net</th></tr></thead>
            <tbody>{b.items.map((i: any, k: number) => (
              <tr key={k}><td>{i.designation}</td><td className="t-right">{i.quantity}</td><td className="t-right">{money(i.unit_price, b.currency)}</td><td className="t-right">{i.discount_pct}</td>
                <td className="t-right">{money(i.gross, b.currency)}</td><td className="t-right">{money(i.discount, b.currency)}</td><td className="t-right">{money(i.net, b.currency)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <Totals c={b} currency={b.currency} taxRate={b.tax_rate} />
        {b.observations && <Info label="Observations" full><div className="pre">{b.observations}</div></Info>}
      </Card>
      <Card title="Pièces justificatives">
        {d.memo_attachments.length > 0 && <><h4 className="sub-sm">Issues du mémorandum</h4><Attachments type="memos" docId={d.memo.id} items={d.memo_attachments} canEdit={false} onChange={reload} compact /></>}
        <h4 className="sub-sm">Du bon de commande</h4>
        <Attachments type="bcs" docId={b.id} items={d.attachments} canEdit={d.actions.canEdit} onChange={reload} />
      </Card>
    </DocShell>
  );
}

export function BcForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const { data: d, error, reload } = useFetch<Detail>(`/bcs/${id}`);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [settings, setSettings] = useState<any>({});
  const [directors, setDirectors] = useState<any[]>([]);
  const [otherBcs, setOtherBcs] = useState<any[]>([]);
  const [f, setF] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const canRate = user?.role === 'DAF' || user?.role === 'ADMIN';

  useEffect(() => {
    Promise.all([api.get('/suppliers?active=1'), api.get('/settings'), api.get('/users/directors'), api.get('/bcs')]).then(([s, st, dirs, bcs]) => {
      setSuppliers(s); setSettings(st); setDirectors(dirs); setOtherBcs(bcs);
    }).catch(toast.error);
  }, [toast]);

  useEffect(() => {
    if (!d) return;
    if (!d.actions.canEdit) { nav(`/bcs/${id}`, { replace: true }); return; }
    const b = d.doc;
    setF({
      directeur_id: b.directeur_id, po_date: b.po_date, supplier_id: b.supplier_id, currency: b.currency, objet: b.objet,
      proforma_number: b.proforma_number ?? '', objectif: b.objectif ?? '', bailleur: b.bailleur ?? '', tax_label: b.tax_label ?? '',
      tax_rate: b.tax_rate, replaced_po_id: b.replaced_po_id, items: b.items.length ? b.items : [{ designation: '', quantity: 1, unit_price: 0, discount_pct: 0 }],
      other_fees: b.other_fees, acompte: b.acompte, observations: b.observations ?? '',
    });
  }, [d, id, nav]);

  const calc = useMemo(() => (f ? poCalc(f.items, Number(f.tax_rate), Number(f.other_fees), Number(f.acompte), f.currency) : null), [f]);
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!d || !f || !calc) return <Spinner />;
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const updItem = (i: number, k: string, v: string) => set('items', f.items.map((x: any, j: number) => (j === i ? { ...x, [k]: v } : x)));
  const supplier = suppliers.find((s) => s.id === f.supplier_id);
  const canDate = (settings.allow_date_edit_roles ?? []).includes(user?.role);

  const save = async (silent = false) => {
    await api.put(`/bcs/${id}`, { ...f, tax_rate: Number(f.tax_rate), other_fees: Number(f.other_fees), acompte: Number(f.acompte), replaced_po_id: f.replaced_po_id || null });
    if (!silent) toast.success('Bon de commande enregistré.');
  };
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast.error(e); } finally { setBusy(false); } };
  const submit = () => run(async () => {
    if (!f.supplier_id) throw new Error('Sélectionnez le fournisseur / prestataire.');
    if (calc.acompte > calc.total_ttc) throw new Error("L'acompte ne peut pas dépasser le total TTC.");
    await save(true);
    await api.post(`/workflow/bcs/${id}/submit`);
    toast.success('Bon de commande soumis à validation.');
    nav(`/bcs/${id}`);
  });

  return (
    <>
      <PageHeader back={`/bcs/${id}`} title={`Bon de commande ${d.doc.number ?? '(à compléter)'}`} subtitle={<StatusBadge status={d.doc.status} label={d.status_label} />} />
      <DossierStepper current={4} memo={d.memo} po={{ id: d.doc.id, status: d.doc.status }} />
      <Card title="II. Bon de commande — Informations générales">
        <p className="muted small">Les données communes sont reprises automatiquement du mémorandum <Link to={`/memos/${d.memo.id}`}>{d.memo.number}</Link>.</p>
        <div className="form-grid">
          <Field label="Préparateur"><input readOnly className="readonly" value={d.preparer?.full_name ?? ''} /></Field>
          <Field label="Directeur de rattachement">
            <select value={f.directeur_id ?? ''} onChange={(e) => set('directeur_id', e.target.value ? Number(e.target.value) : null)}>
              {directors.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
            </select>
          </Field>
          <Field label="Date"><input type="date" value={f.po_date} readOnly={!canDate} className={canDate ? '' : 'readonly'} onChange={(e) => set('po_date', e.target.value)} /></Field>
          <Field label="Numéro du bon de commande"><input readOnly className="readonly" value={d.doc.number ?? 'Généré automatiquement à la soumission'} /></Field>
          <Field label="Fournisseur ou prestataire" required hint={suppliers.length === 0 ? 'Aucun fournisseur : demandez à la DAF / RPM de le créer dans le back-office.' : undefined}>
            <select value={f.supplier_id ?? ''} onChange={(e) => set('supplier_id', e.target.value ? Number(e.target.value) : null)}>
              <option value="">— Sélectionner —</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.raison_sociale}</option>)}
            </select>
          </Field>
          <Field label="Devise" required>
            <select value={f.currency} onChange={(e) => set('currency', e.target.value)}>
              <option value="MGA">MGA – Ariary</option><option value="EUR">EUR – Euro</option><option value="USD">USD – Dollar US</option>
            </select>
          </Field>
          {supplier && (
            <div className="supplier-mini full">
              <strong>{supplier.raison_sociale}</strong> · {supplier.address ?? '—'} · {supplier.phone ?? '—'} · {supplier.email ?? '—'}
            </div>
          )}
          <Field label="Objet" required full><input value={f.objet} onChange={(e) => set('objet', e.target.value)} /></Field>
          <Field label="Numéro de proforma"><input value={f.proforma_number} onChange={(e) => set('proforma_number', e.target.value)} /></Field>
          <Field label="Objectif">
            <select value={f.objectif} onChange={(e) => set('objectif', e.target.value)}>
              <option value="">—</option>{(settings.objectifs ?? []).map((o: string) => <option key={o}>{o}</option>)}
            </select>
          </Field>
          <Field label="Bailleur">
            <select value={f.bailleur} onChange={(e) => set('bailleur', e.target.value)}>
              <option value="">—</option>{(settings.bailleurs ?? []).map((o: string) => <option key={o}>{o}</option>)}
            </select>
          </Field>
          <Field label="Taxe applicable">
            <select value={f.tax_label} onChange={(e) => {
              const t = (settings.taxes ?? []).find((x: any) => x.label === e.target.value);
              setF((x: any) => ({ ...x, tax_label: e.target.value, tax_rate: t ? t.rate : 0 }));
            }}>
              <option value="">Aucune (0 %)</option>
              {(settings.taxes ?? []).map((t: any) => <option key={t.label} value={t.label}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Taux de taxe (%)" hint={canRate ? 'Modifiable (utilisateur autorisé)' : 'Défini par le référentiel des taxes'}>
            <input type="number" min={0} max={100} step="any" value={f.tax_rate} readOnly={!canRate} className={canRate ? '' : 'readonly'} onChange={(e) => set('tax_rate', e.target.value)} />
          </Field>
          <Field label="Bon de commande remplacé (le cas échéant)">
            <select value={f.replaced_po_id ?? ''} onChange={(e) => set('replaced_po_id', e.target.value ? Number(e.target.value) : null)}>
              <option value="">— Aucun —</option>
              {otherBcs.filter((b) => b.id !== d.doc.id && b.number).map((b) => <option key={b.id} value={b.id}>{b.number} – {b.objet}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card title="Tableau des articles">
        <div className="table-scroll">
          <table className="table edit-table">
            <thead><tr><th>Désignation</th><th className="t-right w-qty">Quantité</th><th className="t-right w-money">PU ({f.currency})</th><th className="t-right w-qty">Remise %</th><th className="t-right">Montant brut</th><th className="t-right">Remise</th><th className="t-right">Montant net</th><th /></tr></thead>
            <tbody>
              {f.items.map((it: any, i: number) => (
                <tr key={i}>
                  <td data-label="Désignation"><input value={it.designation} onChange={(e) => updItem(i, 'designation', e.target.value)} /></td>
                  <td data-label="Quantité"><input type="number" min={0} step="any" className="t-right" value={it.quantity} onChange={(e) => updItem(i, 'quantity', e.target.value)} /></td>
                  <td data-label="PU"><input type="number" min={0} step="any" className="t-right" value={it.unit_price} onChange={(e) => updItem(i, 'unit_price', e.target.value)} /></td>
                  <td data-label="Remise %"><input type="number" min={0} max={100} step="any" className="t-right" value={it.discount_pct} onChange={(e) => updItem(i, 'discount_pct', e.target.value)} /></td>
                  <td data-label="Brut" className="t-right">{money(calc.rows[i]?.gross, f.currency)}</td>
                  <td data-label="Remise" className="t-right">{money(calc.rows[i]?.discount, f.currency)}</td>
                  <td data-label="Net" className="t-right strong">{money(calc.rows[i]?.net, f.currency)}</td>
                  <td><button type="button" className="icon-btn danger" aria-label="Supprimer" disabled={f.items.length === 1} onClick={() => set('items', f.items.filter((_: any, j: number) => j !== i))}><Trash2 size={16} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => set('items', [...f.items, { designation: '', quantity: 1, unit_price: 0, discount_pct: 0 }])}><Plus size={16} /> Ajouter une ligne</button>
        <div className="bc-bottom">
          <div className="form-grid one">
            <Field label={`Autres frais (${f.currency})`}><input type="number" min={0} step="any" value={f.other_fees} onChange={(e) => set('other_fees', e.target.value)} /></Field>
            <Field label={`Acompte (${f.currency})`} error={calc.acompte > calc.total_ttc ? "L'acompte dépasse le total TTC." : undefined}>
              <input type="number" min={0} step="any" value={f.acompte} onChange={(e) => set('acompte', e.target.value)} />
            </Field>
            <Field label="Observations"><textarea rows={3} value={f.observations} onChange={(e) => set('observations', e.target.value)} /></Field>
          </div>
          <Totals c={calc} currency={f.currency} taxRate={Number(f.tax_rate)} />
        </div>
      </Card>

      <Card title="Pièces justificatives">
        <Attachments type="bcs" docId={d.doc.id} items={d.attachments} canEdit onChange={reload} />
      </Card>

      <div className="wizard-bar">
        <button className="btn btn-ghost" onClick={() => nav(`/bcs/${id}`)}>Annuler</button>
        <div className="spacer" />
        <button className="btn btn-outline" disabled={busy} onClick={() => run(() => save())}><Save size={16} /> Enregistrer comme brouillon</button>
        <button className="btn btn-primary" disabled={busy} onClick={submit}><Send size={16} /> Soumettre</button>
      </div>
    </>
  );
}
