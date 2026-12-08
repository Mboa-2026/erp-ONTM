import { Router } from 'express';
import { query } from '../db';
import { visibilityClause } from '../services/access';
import { dossierBaseSql, dossierStage } from '../services/documents';
import { allBudgetStatus } from '../services/budget';
import { str } from './util';

const r = Router();

r.get('/', async (req, res) => {
  const u = req.user!;
  const params: unknown[] = [];
  const [vis, vp] = visibilityClause(u, 1);
  params.push(...vp);
  const where = [vis];
  const add = (cond: string, v: unknown) => { params.push(v); where.push(cond.replace('?', `$${params.length}`)); };
  if (str(req.query.from)) add('m.memo_date >= ?::date', req.query.from);
  if (str(req.query.to)) add('m.memo_date <= ?::date', req.query.to);
  if (req.query.requester_id) add('m.requester_id = ?', Number(req.query.requester_id));
  if (req.query.directeur_id) add('m.directeur_id = ?', Number(req.query.directeur_id));
  if (req.query.category_id) add('c.id = ?', Number(req.query.category_id));
  if (req.query.budget_line_id) add('bl.id = ?', Number(req.query.budget_line_id));

  const rows = (await query<any>(`${dossierBaseSql()} WHERE ${where.join(' AND ')} ORDER BY last_update DESC`, params)).map((r) => ({
    ...r,
    ...dossierStage(r),
  }));
  const statusFilter = str(req.query.status);
  const list = statusFilter ? rows.filter((r) => r.status === statusFilter) : rows;

  // Indicateurs sur les documents (mémos, BC, DP) visibles et filtrés
  const memoIds = list.map((r) => r.memo_id);
  const docs = memoIds.length
    ? await query<any>(
        `SELECT 'MEMO' AS t, status, total_amount AS amt, 0 AS acompte, 0 AS reste FROM memos WHERE id = ANY($1)
         UNION ALL SELECT 'BC', status, total_ttc, acompte, solde FROM purchase_orders WHERE memo_id = ANY($1)
         UNION ALL SELECT 'DP', status, montant_total, acompte_paye, reste_a_payer FROM payment_requests WHERE memo_id = ANY($1)`,
        [memoIds],
      )
    : [];
  const count = (pred: (d: any) => boolean) => docs.filter(pred).length;
  const sum = (arr: any[], k: string) => arr.reduce((s, x) => s + Number(x[k] ?? 0), 0);
  const dpsSubmitted = docs.filter((d) => d.t === 'DP' && d.status !== 'BROUILLON');
  const memosSubmitted = docs.filter((d) => d.t === 'MEMO' && d.status !== 'BROUILLON');
  const kpis = {
    total_memos: docs.filter((d) => d.t === 'MEMO').length,
    pending: count((d) => d.status === 'SOUMIS'),
    in_progress: count((d) => d.status === 'EN_COURS' || d.status === 'RETOURNE'),
    validated: count((d) => d.status === 'APPROUVE' || d.status === 'PAYE'),
    refused: count((d) => d.status === 'REFUSE'),
    dp_approved: count((d) => d.t === 'DP' && (d.status === 'APPROUVE' || d.status === 'PAYE')),
    dp_paid: count((d) => d.t === 'DP' && d.status === 'PAYE'),
    amount_requested: sum(memosSubmitted, 'amt'),
    amount_dp: sum(dpsSubmitted, 'amt'),
    amount_acompte: sum(dpsSubmitted, 'acompte'),
    amount_reste: sum(dpsSubmitted, 'reste'),
  };

  // Évolution mensuelle (12 derniers mois)
  const months: { month: string; demande: number; approuve: number; paye: number; nombre: number }[] = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, demande: 0, approuve: 0, paye: 0, nombre: 0 });
  }
  for (const r of list) {
    const m = months.find((x) => x.month === String(r.memo_date).slice(0, 7));
    if (!m) continue;
    if (r.memo_status !== 'BROUILLON') { m.demande += Number(r.memo_amount); m.nombre += 1; }
    if (r.dp_status === 'APPROUVE' || r.dp_status === 'PAYE') m.approuve += Number(r.dp_total);
    if (r.dp_status === 'PAYE') m.paye += Number(r.dp_total);
  }

  // Répartition par statut / étape / volet
  const byStatus: Record<string, { status: string; label: string; count: number }> = {};
  const byStage: Record<string, number> = { MEMO: 0, BC: 0, DP: 0 };
  const byCategory: Record<string, { category: string; montant: number; nombre: number }> = {};
  for (const r of list) {
    byStatus[r.status] ??= { status: r.status, label: r.status_label, count: 0 };
    byStatus[r.status].count++;
    byStage[r.stage]++;
    const cat = r.category ?? 'Non renseigné';
    byCategory[cat] ??= { category: cat, montant: 0, nombre: 0 };
    if (r.memo_status !== 'BROUILLON') { byCategory[cat].montant += r.amount; byCategory[cat].nombre++; }
  }

  // Budget par volet (vue globale finance)
  const budget = await allBudgetStatus();
  const budgetByCat: Record<string, any> = {};
  for (const b of budget) {
    if (b.kind !== 'DEPENSE') continue;
    budgetByCat[b.category] ??= { category: b.category, previsionnel: 0, engage: 0, paye: 0, disponible: 0 };
    const x = budgetByCat[b.category];
    x.previsionnel += b.previsionnel; x.engage += b.engage; x.paye += b.paye; x.disponible += b.disponible;
  }

  res.json({
    kpis,
    monthly: months,
    by_status: Object.values(byStatus),
    by_stage: Object.entries(byStage).map(([stage, count]) => ({ stage, count })),
    by_category: Object.values(byCategory).sort((a, b) => b.montant - a.montant),
    budget_by_category: Object.values(budgetByCat),
    payments: { acompte: kpis.amount_acompte, reste: kpis.amount_reste },
    recent: list.slice(0, 50),
  });
});

export default r;
