// ============================================================
// Calculs financiers — mêmes formules côté client (client/src/lib/calc.ts)
// MGA : arrondi à l'unité ; EUR/USD : arrondi au centime.
// ============================================================
export type Currency = 'MGA' | 'EUR' | 'USD';

export const decimalsFor = (c: Currency | string) => (c === 'MGA' ? 0 : 2);

export function round(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const f = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * f) / f;
}

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? parseFloat(v.replace(/\s/g, '').replace(',', '.')) : Number(v);
  return Number.isFinite(n) ? n : 0;
};

// ---------- Mémorandum : articles ----------
export interface MemoItem { designation: string; quantity: number; unit_price: number; total: number }
export function computeMemoItems(items: any[], currency: Currency = 'MGA') {
  const d = decimalsFor(currency);
  const rows: MemoItem[] = (items ?? []).map((i) => {
    const quantity = Math.max(0, num(i.quantity));
    const unit_price = Math.max(0, num(i.unit_price));
    return { designation: String(i.designation ?? '').trim(), quantity, unit_price, total: round(quantity * unit_price, d) };
  });
  return { items: rows, total: round(rows.reduce((s, r) => s + r.total, 0), d) };
}

// ---------- Mémorandum : bénéficiaires ----------
export interface Beneficiary { name: string; amount: number; observation: string }
export function computeBeneficiaries(list: any[], currency: Currency = 'MGA') {
  const d = decimalsFor(currency);
  const rows: Beneficiary[] = (list ?? []).map((b) => ({
    name: String(b.name ?? '').trim(),
    amount: round(Math.max(0, num(b.amount)), d),
    observation: String(b.observation ?? '').trim(),
  }));
  return { beneficiaries: rows, total: round(rows.reduce((s, r) => s + r.amount, 0), d) };
}

// ---------- Bon de commande ----------
export interface PoItem {
  designation: string; quantity: number; unit_price: number; discount_pct: number;
  gross: number; discount: number; net: number;
}
export function computePo(input: { items: any[]; tax_rate: number; other_fees: number; acompte: number; currency: Currency }) {
  const d = decimalsFor(input.currency);
  const items: PoItem[] = (input.items ?? []).map((i) => {
    const quantity = Math.max(0, num(i.quantity));
    const unit_price = Math.max(0, num(i.unit_price));
    const discount_pct = Math.min(100, Math.max(0, num(i.discount_pct)));
    const gross = round(quantity * unit_price, d);
    const discount = round((gross * discount_pct) / 100, d);
    return { designation: String(i.designation ?? '').trim(), quantity, unit_price, discount_pct, gross, discount, net: round(gross - discount, d) };
  });
  const gross_total = round(items.reduce((s, i) => s + i.gross, 0), d);
  const discount_total = round(items.reduce((s, i) => s + i.discount, 0), d);
  const subtotal = round(items.reduce((s, i) => s + i.net, 0), d);
  const tax_rate = Math.max(0, num(input.tax_rate));
  const tax_amount = round((subtotal * tax_rate) / 100, d);
  const other_fees = round(Math.max(0, num(input.other_fees)), d);
  const total_ttc = round(subtotal + tax_amount + other_fees, d);
  const acompte = round(Math.max(0, num(input.acompte)), d);
  const solde = round(total_ttc - acompte, d);
  return { items, gross_total, discount_total, subtotal, tax_rate, tax_amount, other_fees, total_ttc, acompte, solde };
}

// ---------- Demande de paiement ----------
export function computePayment(montantTotal: unknown, acompte: unknown) {
  const total = round(Math.max(0, num(montantTotal)), 0);
  const acompte_paye = round(Math.max(0, num(acompte)), 0);
  const reste = round(total - acompte_paye, 0);
  const pct = (v: number) => (total > 0 ? round((v / total) * 100, 2) : 0); // pas de division par zéro
  return {
    montant_total: total,
    acompte_paye,
    reste_a_payer: reste,
    pct_total: total > 0 ? 100 : 0,
    pct_acompte: pct(acompte_paye),
    pct_reste: pct(reste),
    acompte_superieur: acompte_paye > total,
  };
}
