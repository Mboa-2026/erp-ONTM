import { Router } from 'express';
import { z } from 'zod';
import { one, query, tx } from '../db';
import { assertEdit, assertView, loadDoc, visibilityClause } from '../services/access';
import { audit, diff } from '../services/audit';
import { computeBeneficiaries, computeMemoItems } from '../services/calc';
import { buildDetail } from '../services/documents';
import { getSettings } from '../services/settings';
import { statusLabel } from '../services/workflow';
import { badRequest, forbidden } from '../errors';
import { intParam, str } from './util';

const r = Router();

r.get('/', async (req, res) => {
  const params: unknown[] = [];
  const [vis, vp] = visibilityClause(req.user!, 1);
  params.push(...vp);
  const where = [vis];
  const status = str(req.query.status);
  if (status) { params.push(status); where.push(`m.status = $${params.length}`); }
  const q = str(req.query.q);
  if (q) { params.push(`%${q}%`); where.push(`(m.objet ILIKE $${params.length} OR m.number ILIKE $${params.length})`); }
  if (req.query.mine === '1') { params.push(req.user!.id); where.push(`m.requester_id = $${params.length}`); }
  const rows = await query<any>(
    `SELECT m.id, m.number, m.objet, m.memo_date, m.status, m.total_amount, m.has_procurement, m.wizard_step, m.created_at,
       ru.full_name AS requester_name, du.full_name AS directeur_name, bl.code AS budget_code
     FROM memos m JOIN users ru ON ru.id=m.requester_id LEFT JOIN users du ON du.id=m.directeur_id
     LEFT JOIN budget_lines bl ON bl.id=m.budget_line_id
     WHERE ${where.join(' AND ')} ORDER BY m.created_at DESC LIMIT 500`,
    params,
  );
  res.json(rows.map((x) => ({ ...x, status_label: statusLabel('MEMO', x.status) })));
});

r.get('/:id', async (req, res) => {
  const ctx = await loadDoc('MEMO', intParam(req));
  assertView(req.user!, ctx);
  res.json(await buildDetail(req.user!, ctx));
});

const itemSchema = z.object({ designation: z.string().max(500).default(''), quantity: z.coerce.number().default(0), unit_price: z.coerce.number().default(0) });
const benSchema = z.object({ name: z.string().max(255).default(''), amount: z.coerce.number().default(0), observation: z.string().max(500).default('') });
const memoSchema = z.object({
  directeur_id: z.number().int().nullish(),
  objet: z.string().max(1000).default(''),
  memo_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  budget_line_id: z.number().int().nullish(),
  description: z.string().max(20000).default(''),
  impacts: z.string().max(20000).default(''),
  has_procurement: z.boolean().nullish(),
  items: z.array(itemSchema).max(200).default([]),
  beneficiaries: z.array(benSchema).max(500).default([]),
  wizard_step: z.number().int().min(1).max(3).default(1),
});

async function normalize(b: z.infer<typeof memoSchema>) {
  if (b.directeur_id) {
    const d = await one("SELECT 1 FROM users WHERE id=$1 AND role='DIRECTEUR' AND active", [b.directeur_id]);
    if (!d) throw badRequest('Directeur de rattachement invalide.');
  }
  if (b.budget_line_id) {
    const l = await one('SELECT 1 FROM budget_lines WHERE id=$1 AND active', [b.budget_line_id]);
    if (!l) throw badRequest('Ligne budgétaire invalide ou désactivée.');
  }
  const items = computeMemoItems(b.items);
  const bens = computeBeneficiaries(b.beneficiaries);
  const total = b.has_procurement === true ? items.total : b.has_procurement === false ? bens.total : 0;
  return { items: items.items, beneficiaries: bens.beneficiaries, total };
}

r.post('/', async (req, res) => {
  if (req.user!.role === 'ADMIN') throw forbidden("L'administrateur ne crée pas de demandes.");
  const b = memoSchema.parse(req.body);
  const s = await getSettings();
  const n = await normalize(b);
  const canDate = (s.allow_date_edit_roles ?? []).includes(req.user!.role);
  const row = await one<any>(
    `INSERT INTO memos (requester_id, directeur_id, to_label, objet, memo_date, budget_line_id, description, impacts,
       has_procurement, items, beneficiaries, total_amount, wizard_step)
     VALUES ($1,$2,$3,$4,COALESCE($5::date, CURRENT_DATE),$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [req.user!.id, b.directeur_id ?? null, s.de_name, b.objet.trim(), canDate ? b.memo_date ?? null : null, b.budget_line_id ?? null,
     b.description, b.impacts, b.has_procurement ?? null, JSON.stringify(n.items), JSON.stringify(n.beneficiaries), n.total, b.wizard_step],
  );
  await audit(req, 'MEMO_CREATION', 'MEMO', row.id, { objet: b.objet });
  res.status(201).json(row);
});

r.put('/:id', async (req, res) => {
  const id = intParam(req);
  const b = memoSchema.parse(req.body);
  const s = await getSettings();
  await tx(async (db) => {
    const ctx = await loadDoc('MEMO', id, db, true);
    assertEdit(req.user!, ctx);
    const n = await normalize(b);
    const canDate = (s.allow_date_edit_roles ?? []).includes(req.user!.role);
    const next = {
      directeur_id: b.directeur_id ?? null, objet: b.objet.trim(), memo_date: canDate && b.memo_date ? b.memo_date : ctx.doc.memo_date,
      budget_line_id: b.budget_line_id ?? null, description: b.description, impacts: b.impacts, has_procurement: b.has_procurement ?? null,
      items: n.items, beneficiaries: n.beneficiaries, total_amount: n.total,
    };
    await query(
      `UPDATE memos SET directeur_id=$2, to_label=$3, objet=$4, memo_date=$5, budget_line_id=$6, description=$7, impacts=$8,
         has_procurement=$9, items=$10, beneficiaries=$11, total_amount=$12, wizard_step=GREATEST(wizard_step,$13), updated_at=NOW() WHERE id=$1`,
      [id, next.directeur_id, s.de_name, next.objet, next.memo_date, next.budget_line_id, next.description, next.impacts,
       next.has_procurement, JSON.stringify(next.items), JSON.stringify(next.beneficiaries), next.total_amount, b.wizard_step],
      db,
    );
    const changes = diff(ctx.doc, next, Object.keys(next));
    if (Object.keys(changes).length) await audit(req, 'MEMO_MODIFICATION', 'MEMO', id, changes, db);
  });
  res.json({ ok: true });
});

r.delete('/:id', async (req, res) => {
  const id = intParam(req);
  await tx(async (db) => {
    const ctx = await loadDoc('MEMO', id, db, true);
    assertEdit(req.user!, ctx);
    if (ctx.doc.number || ctx.doc.status !== 'BROUILLON') throw forbidden('Seul un brouillon jamais soumis peut être supprimé.');
    const atts = await query<any>("SELECT stored_name FROM attachments WHERE entity_type='MEMO' AND entity_id=$1", [id], db);
    await query("DELETE FROM attachments WHERE entity_type='MEMO' AND entity_id=$1", [id], db);
    await query('DELETE FROM memos WHERE id=$1', [id], db);
    await audit(req, 'MEMO_SUPPRESSION_BROUILLON', 'MEMO', id, { objet: ctx.doc.objet }, db);
    const { safeUnlink, storedPath } = await import('../services/uploads');
    atts.forEach((a) => safeUnlink(storedPath(a.stored_name)));
  });
  res.json({ ok: true });
});

export default r;
