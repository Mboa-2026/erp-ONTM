export const decimalsFor = (c: string) => (c === 'MGA' ? 0 : 2);

export function money(v: number | string | null | undefined, currency = 'MGA') {
  const n = Number(v ?? 0);
  const d = decimalsFor(currency);
  return `${n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })} ${currency}`;
}

/** Montants compacts pour les axes de graphique : 1,2 M ; 350 k */
export function compact(v: number) {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Md`;
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e3) return `${(v / 1e3).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} k`;
  return v.toLocaleString('fr-FR');
}

export const fdate = (v?: string | null) => (v ? new Date(v.length === 10 ? v + 'T00:00:00' : v).toLocaleDateString('fr-FR') : '—');
export const fdatetime = (v?: string | null) =>
  v ? new Date(v).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const fsize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} Mo` : `${Math.ceil(b / 1024)} Ko`);
export const today = () => new Date().toISOString().slice(0, 10);
