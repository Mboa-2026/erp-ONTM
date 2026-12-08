import { Db, one, pool, query } from '../db';
import { getSettings } from './settings';

export interface BudgetStatus {
  budget_line_id: number;
  code: string;
  label: string;
  previsionnel: number;
  engage: number;
  paye: number;
  disponible: number;
  method: 'ENGAGE' | 'PAYE';
}

/**
 * Méthode de calcul (paramétrable) :
 *  - engagé  = Σ ENGAGEMENT − Σ ANNULATION + Σ AJUSTEMENT
 *  - payé    = Σ PAIEMENT
 *  - disponible = prévisionnel − engagé   (méthode ENGAGE, par défaut)
 *               = prévisionnel − payé     (méthode PAYE)
 * Un engagement n'est créé qu'une fois par DP (contrôle d'unicité) et toute réouverture
 * crée un mouvement ANNULATION : aucune double déduction possible.
 */
export const BUDGET_AGG_SQL = `
  SELECT bl.id AS budget_line_id, bl.code, bl.label, bl.category_id, bl.budget_previsionnel AS previsionnel,
    COALESCE(SUM(CASE WHEN mv.movement_type='ENGAGEMENT' THEN mv.amount
                      WHEN mv.movement_type='ANNULATION' THEN -mv.amount
                      WHEN mv.movement_type='AJUSTEMENT' THEN mv.amount ELSE 0 END),0) AS engage,
    COALESCE(SUM(CASE WHEN mv.movement_type='PAIEMENT' THEN mv.amount ELSE 0 END),0) AS paye
  FROM budget_lines bl
  LEFT JOIN budget_movements mv ON mv.budget_line_id = bl.id
`;

export async function budgetStatus(lineId: number, db: Db = pool): Promise<BudgetStatus | null> {
  const s = await getSettings(db);
  const r = await one<any>(`${BUDGET_AGG_SQL} WHERE bl.id = $1 GROUP BY bl.id`, [lineId], db);
  if (!r) return null;
  const method = s.budget_method === 'PAYE' ? 'PAYE' : 'ENGAGE';
  return { ...r, method, disponible: r.previsionnel - (method === 'PAYE' ? r.paye : r.engage) };
}

export async function allBudgetStatus(db: Db = pool) {
  const s = await getSettings(db);
  const method = s.budget_method === 'PAYE' ? 'PAYE' : 'ENGAGE';
  const rows = await query<any>(
    `SELECT x.*, c.name AS category, c.kind, c.sort_order AS cat_order FROM (${BUDGET_AGG_SQL} GROUP BY bl.id) x
     JOIN budget_categories c ON c.id = x.category_id ORDER BY c.sort_order, x.code`,
    [],
    db,
  );
  return rows.map((r) => ({ ...r, method, disponible: r.previsionnel - (method === 'PAYE' ? r.paye : r.engage) }));
}

export async function addMovement(
  db: Db,
  m: { lineId: number; type: 'ENGAGEMENT' | 'PAIEMENT' | 'ANNULATION' | 'AJUSTEMENT'; amount: number; dpId?: number | null; reference?: string; note?: string; userId?: number | null },
) {
  await query(
    `INSERT INTO budget_movements (budget_line_id, movement_type, amount, dp_id, reference, note, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [m.lineId, m.type, m.amount, m.dpId ?? null, m.reference ?? null, m.note ?? null, m.userId ?? null],
    db,
  );
}

/** Montant net actuellement engagé pour une DP (ENGAGEMENT − ANNULATION). */
export async function dpNetEngagement(dpId: number, db: Db): Promise<number> {
  const r = await one<{ v: number }>(
    `SELECT COALESCE(SUM(CASE WHEN movement_type='ENGAGEMENT' THEN amount WHEN movement_type='ANNULATION' THEN -amount ELSE 0 END),0) AS v
     FROM budget_movements WHERE dp_id = $1`,
    [dpId],
    db,
  );
  return r?.v ?? 0;
}
