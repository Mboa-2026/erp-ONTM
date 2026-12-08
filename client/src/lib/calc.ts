// Mêmes formules que le serveur (server/src/services/calc.ts) : affichage instantané,
// le serveur recalcule et fait foi.
import { decimalsFor } from './format';

export function round(value: number, decimals = 2) {
  if (!Number.isFinite(value)) return 0;
  const f = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * f) / f;
}
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function memoItems(items: any[], currency = 'MGA') {
  const d = decimalsFor(currency);
  const rows = items.map((i) => ({ ...i, total: round(Math.max(0, num(i.quantity)) * Math.max(0, num(i.unit_price)), d) }));
  return { rows, total: round(rows.reduce((s, r) => s + r.total, 0), d) };
}

export function beneficiariesTotal(list: any[], currency = 'MGA') {
  const d = decimalsFor(currency);
  return round(list.reduce((s, b) => s + round(Math.max(0, num(b.amount)), d), 0), d);
}

export function poCalc(items: any[], taxRate: number, otherFees: number, acompte: number, currency: string) {
  const d = decimalsFor(currency);
  const rows = items.map((i) => {
    const q = Math.max(0, num(i.quantity));
    const pu = Math.max(0, num(i.unit_price));
    const pct = Math.min(100, Math.max(0, num(i.discount_pct)));
    const gross = round(q * pu, d);
    const discount = round((gross * pct) / 100, d);
    return { ...i, gross, discount, net: round(gross - discount, d) };
  });
  const subtotal = round(rows.reduce((s, r) => s + r.net, 0), d);
  const discount_total = round(rows.reduce((s, r) => s + r.discount, 0), d);
  const tax_amount = round((subtotal * Math.max(0, num(taxRate))) / 100, d);
  const fees = round(Math.max(0, num(otherFees)), d);
  const total_ttc = round(subtotal + tax_amount + fees, d);
  const ac = round(Math.max(0, num(acompte)), d);
  return { rows, subtotal, discount_total, tax_amount, other_fees: fees, total_ttc, acompte: ac, solde: round(total_ttc - ac, d) };
}

export function paymentCalc(total: unknown, acompte: unknown) {
  const t = round(Math.max(0, num(total)), 0);
  const a = round(Math.max(0, num(acompte)), 0);
  const reste = round(t - a, 0);
  const pct = (v: number) => (t > 0 ? round((v / t) * 100, 2) : 0);
  return { total: t, acompte: a, reste, pct_total: t > 0 ? 100 : 0, pct_acompte: pct(a), pct_reste: pct(reste), invalid: a > t };
}
