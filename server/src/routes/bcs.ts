import { Router } from 'express';
import { z } from 'zod';
import { one, query, tx } from '../db';
import { assertEdit, assertView, loadDoc, visibilityClause } from '../services/access';
import { audit, diff } from '../services/audit';
import { computePo } from '../services/calc';
import { buildDetail } from '../services/documents';
import { getSettings } from '../services/settings';
import { statusLabel } from '../services/workflow';
import { badRequest, conflict, forbidden } from '../errors';
import { intParam, str } from './util';

const r = Router();

r.get('/', async (req, res) => {
  const params: unknown[] = [];
  const [vis, vp] = visibilityClause(req.user!, 1);
  params.push(...vp);
  const where = [vis];
  const status = str(req.query.status);
  if (status) { params.push(status); where.push(`p.status = $${params.length}`); }
  const q = str(req.query.q);
  if (q) { params.push(`%${q}%`); where.push(`(p.objet ILIKE $${params.length} OR p.number ILIKE $${params.length} OR m.number ILIKE $${params.length})`); }
  const rows = await query<any>(
    `SELECT p.id, p.number, p.objet, p.po_date, p.status, p.currency, p.total_ttc, p.solde, p.created_at,
       m.id AS memo_id, m.number AS memo_number, s.raison_sociale AS supplier_name, u.full_name AS preparer_name
     FROM purchase_orders p JOIN memos m ON m.id=p.memo_id LEFT JOIN suppliers s ON s.id=p.supplier_id
     JOIN users u ON u.id=p.preparer_id WHERE ${where.join(' AND ')} ORDER BY p.created_at DESC LIMIT 500`,
    params,
  );
  res.json(rows.map((x) => ({ ...x, status_label: statusLabel('BC', x.status) })));
});

r.get('/:id', async (req, res) => {
  const ctx = await loadDoc('BC', intParam(req));
  assertView(req.user!, ctx);
  res.json(await buildDetail(req.user!, ctx));
});

/** Nouveau BC (ex. BC de remplacement) pour un mémorandum approuvé avec passation de marchés. */
r.post('/', async (req, res) => {
  const b = z.object({ memo_id: z.number().int(), replaced_po_id: z.number().int().nullish() }).parse(req.body);
  const memoCtx = await loadDoc('MEMO', b.memo_id);
  if (memoCtx.requesterId !== req.user!.id) throw forbidden('Seul le demandeur du mémorandum peut créer un bon de commande.');
  if (memoCtx.doc.status !== 'APPROUVE' || !memoCtx.doc.has_procurement) throw conflict('Le mémorandum doit être approuvé et comporter une passation de marchés.');
  const draft = await one("SELECT id FROM purchase_orders WHERE memo_id=$1 AND status IN ('BROUILLON','SOUMIS','EN_COURS','RETOURNE')", [b.memo_id]);
  if (draft) throw conflict('Un bon de commande est déjà en cours pour ce mémorandum.');
  let replaced = null;
  if (b.replaced_po_id) {
    replaced = await one<any>('SELECT * FROM purchase_orders WHERE id=$1 AND memo_id=$2', [b.replaced_po_id, b.memo_id]);
    if (!replaced) throw badRequest('BC remplacé invalide.');
  }
  const src = replaced ?? { items: memoCtx.doc.items.map((i: any) => ({ ...i, discount_pct: 0 })), currency: 'MGA', tax_rate: 0, other_fees: 0, acompte: 0 };
  const c = computePo({ items: src.items, tax_rate: src.tax_rate, other_fees: src.other_fees, acompte: src.acompte, currency: src.currency });
  const row = await one<any>(
    `INSERT INTO purchase_orders (memo_id, preparer_id, directeur_id, objet, items, currency, tax_label, tax_rate, subtotal, discount_total,
       tax_amount, other_fees, total_ttc, acompte, solde, supplier_id, replaced_po_id, objectif, bailleur)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id`,
    [b.memo_id, req.user!.id, memoCtx.doc.directeur_id, memoCtx.doc.objet, JSON.stringify(c.items), src.currency, replaced?.tax_label ?? null,
     c.tax_rate, c.subtotal, c.discount_total, c.tax_amount, c.other_fees, c.total_ttc, c.acompte, c.solde, replaced?.supplier_id ?? null,
     replaced?.id ?? null, replaced?.objectif ?? null, replaced?.bailleur ?? null],
  );
  await audit(req, 'BC_CREATION', 'BC', row.id, { memo: memoCtx.doc.number, remplace: replaced?.number ?? null });
  res.status(201).json(row);
});

const itemSchema = z.object({
  designation: z.string().max(500).default(''),
  quantity: z.coerce.number().default(0),
  unit_price: z.coerce.number().default(0),
  discount_pct: z.coerce.number().default(0),
});
const poSchema = z.object({
  directeur_id: z.number().int().nullish(),
  po_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  supplier_id: z.number().int().nullish(),
  currency: z.enum(['MGA', 'EUR', 'USD']),
  objet: z.string().max(1000).default(''),
  proforma_number: z.string().max(120).nullish(),
  objectif: z.string().max(120).nullish(),
  bailleur: z.string().max(190).nullish(),
  tax_label: z.string().max(120).nullish(),
  tax_rate: z.coerce.number().min(0).max(100).default(0),
  replaced_po_id: z.number().int().nullish(),
  items: z.array(itemSchema).max(200).default([]),
  other_fees: z.coerce.number().min(0).default(0),
  acompte: z.coerce.number().min(0).default(0),
  observations: z.string().max(5000).nullish(),
});

r.put('/:id', async (req, res) => {
  const id = intParam(req);
  const b = poSchema.parse(req.body);
  const s = await getSettings();
  await tx(async (db) => {
    const ctx = await loadDoc('BC', id, db, true);
    assertEdit(req.user!, ctx);
    if (b.supplier_id && !(await one('SELECT 1 FROM suppliers WHERE id=$1 AND active', [b.supplier_id], db))) throw badRequest('Fournisseur invalide.');
    if (b.replaced_po_id && (b.replaced_po_id === id || !(await one('SELECT 1 FROM purchase_orders WHERE id=$1', [b.replaced_po_id], db))))
      throw badRequest('BC remplacé invalide.');
    // Taux de taxe : imposé par le référentiel, sauf pour les utilisateurs autorisés (DAF / Admin)
    let rate = b.tax_rate;
    if (!['DAF', 'ADMIN'].includes(req.user!.role)) {
      const tax = (s.taxes ?? []).find((t: any) => t.label === b.tax_label);
      rate = tax ? Number(tax.rate) : 0;
    }
    const c = computePo({ items: b.items, tax_rate: rate, other_fees: b.other_fees, acompte: b.acompte, currency: b.currency });
    if (c.acompte > c.total_ttc) throw badRequest("L'acompte ne peut pas dépasser le total TTC.");
    const canDate = (s.allow_date_edit_roles ?? []).includes(req.user!.role);
    const next = {
      directeur_id: b.directeur_id ?? ctx.doc.directeur_id, po_date: canDate && b.po_date ? b.po_date : ctx.doc.po_date,
      supplier_id: b.supplier_id ?? null, currency: b.currency, objet: b.objet.trim(), proforma_number: b.proforma_number ?? null,
      objectif: b.objectif ?? null, bailleur: b.bailleur ?? null, tax_label: b.tax_label ?? null, tax_rate: c.tax_rate,
      replaced_po_id: b.replaced_po_id ?? null, items: c.items, subtotal: c.subtotal, discount_total: c.discount_total,
      tax_amount: c.tax_amount, other_fees: c.other_fees, total_ttc: c.total_ttc, acompte: c.acompte, solde: c.solde,
      observations: b.observations ?? null,
    };
    await query(
      `UPDATE purchase_orders SET directeur_id=$2, po_date=$3, supplier_id=$4, currency=$5, objet=$6, proforma_number=$7, objectif=$8,
         bailleur=$9, tax_label=$10, tax_rate=$11, replaced_po_id=$12, items=$13, subtotal=$14, discount_total=$15, tax_amount=$16,
         other_fees=$17, total_ttc=$18, acompte=$19, solde=$20, observations=$21, updated_at=NOW() WHERE id=$1`,
      [id, next.directeur_id, next.po_date, next.supplier_id, next.currency, next.objet, next.proforma_number, next.objectif, next.bailleur,
       next.tax_label, next.tax_rate, next.replaced_po_id, JSON.stringify(next.items), next.subtotal, next.discount_total, next.tax_amount,
       next.other_fees, next.total_ttc, next.acompte, next.solde, next.observations],
      db,
    );
    const changes = diff(ctx.doc, next, Object.keys(next));
    if (Object.keys(changes).length) await audit(req, 'BC_MODIFICATION', 'BC', id, changes, db);
  });
  res.json({ ok: true });
});

export default r;
