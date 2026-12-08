import { Router } from 'express';
import { z } from 'zod';
import { one, pool, query } from '../db';
import { requireRole } from '../middleware/auth';
import { audit, diff } from '../services/audit';
import { addMovement, allBudgetStatus } from '../services/budget';
import { badRequest, notFound } from '../errors';
import { intParam } from './util';

const r = Router();
const manage = requireRole('ADMIN', 'DAF');

/** Volets + lignes, pour les listes déroulantes (lignes actives uniquement si ?active=1). */
r.get('/tree', async (req, res) => {
  const onlyActive = req.query.active === '1';
  const cats = await query<any>(`SELECT * FROM budget_categories ${onlyActive ? 'WHERE active' : ''} ORDER BY sort_order, id`);
  const lines = await query<any>(`SELECT * FROM budget_lines ${onlyActive ? 'WHERE active' : ''} ORDER BY sort_order, id`);
  res.json(cats.map((c) => ({ ...c, lines: lines.filter((l) => l.category_id === c.id) })));
});

r.get('/status', async (_req, res) => {
  res.json(await allBudgetStatus());
});

r.get('/movements', async (req, res) => {
  const lineId = req.query.line_id ? Number(req.query.line_id) : null;
  res.json(
    await query(
      `SELECT mv.*, bl.code, bl.label, u.full_name AS created_by_name, dp.number AS dp_number
       FROM budget_movements mv JOIN budget_lines bl ON bl.id = mv.budget_line_id
       LEFT JOIN users u ON u.id = mv.created_by LEFT JOIN payment_requests dp ON dp.id = mv.dp_id
       ${lineId ? 'WHERE mv.budget_line_id = $1' : ''} ORDER BY mv.created_at DESC LIMIT 500`,
      lineId ? [lineId] : [],
    ),
  );
});

r.post('/movements', manage, async (req, res) => {
  const b = z.object({ budget_line_id: z.number().int(), amount: z.number(), note: z.string().trim().min(3).max(500) }).parse(req.body);
  if (!(await one('SELECT 1 FROM budget_lines WHERE id=$1', [b.budget_line_id]))) throw notFound();
  await addMovement(pool, { lineId: b.budget_line_id, type: 'AJUSTEMENT', amount: b.amount, note: b.note, userId: req.user!.id });
  await audit(req, 'BUDGET_AJUSTEMENT', 'BUDGET', b.budget_line_id, b);
  res.status(201).json({ ok: true });
});

const catSchema = z.object({
  name: z.string().trim().min(2).max(255),
  kind: z.enum(['RECETTE', 'DEPENSE']),
  sort_order: z.number().int().default(0),
  active: z.boolean().default(true),
});
r.post('/categories', manage, async (req, res) => {
  const b = catSchema.parse(req.body);
  const row = await one<any>('INSERT INTO budget_categories (name, kind, sort_order, active) VALUES ($1,$2,$3,$4) RETURNING id', [b.name, b.kind, b.sort_order, b.active]);
  await audit(req, 'VOLET_CREATION', 'BUDGET_CATEGORY', row.id, b);
  res.status(201).json(row);
});
r.put('/categories/:id', manage, async (req, res) => {
  const id = intParam(req);
  const b = catSchema.parse(req.body);
  const before = await one<any>('SELECT * FROM budget_categories WHERE id=$1', [id]);
  if (!before) throw notFound();
  await query('UPDATE budget_categories SET name=$2, kind=$3, sort_order=$4, active=$5 WHERE id=$1', [id, b.name, b.kind, b.sort_order, b.active]);
  await audit(req, 'VOLET_MODIFICATION', 'BUDGET_CATEGORY', id, diff(before, b, ['name', 'kind', 'sort_order', 'active']));
  res.json({ ok: true });
});

const lineSchema = z.object({
  category_id: z.number().int(),
  code: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(1000),
  budget_previsionnel: z.number().min(0),
  sort_order: z.number().int().default(0),
  active: z.boolean().default(true),
});
r.post('/lines', manage, async (req, res) => {
  const b = lineSchema.parse(req.body);
  try {
    const row = await one<any>(
      'INSERT INTO budget_lines (category_id, code, label, budget_previsionnel, sort_order, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [b.category_id, b.code, b.label, b.budget_previsionnel, b.sort_order, b.active],
    );
    await audit(req, 'CODE_BUDGETAIRE_CREATION', 'BUDGET_LINE', row.id, b);
    res.status(201).json(row);
  } catch (e: any) {
    if (e.code === '23505') throw badRequest('Ce code existe déjà avec ce libellé dans ce volet.');
    throw e;
  }
});
r.put('/lines/:id', manage, async (req, res) => {
  const id = intParam(req);
  const b = lineSchema.parse(req.body);
  const before = await one<any>('SELECT * FROM budget_lines WHERE id=$1', [id]);
  if (!before) throw notFound();
  await query(
    'UPDATE budget_lines SET category_id=$2, code=$3, label=$4, budget_previsionnel=$5, sort_order=$6, active=$7 WHERE id=$1',
    [id, b.category_id, b.code, b.label, b.budget_previsionnel, b.sort_order, b.active],
  );
  await audit(req, 'CODE_BUDGETAIRE_MODIFICATION', 'BUDGET_LINE', id, diff(before, b, ['category_id', 'code', 'label', 'budget_previsionnel', 'active']));
  res.json({ ok: true });
});

export default r;
