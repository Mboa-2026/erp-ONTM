import { Router } from 'express';
import { z } from 'zod';
import { one, query, tx } from '../db';
import { assertEdit, assertView, loadDoc, visibilityClause } from '../services/access';
import { audit, diff } from '../services/audit';
import { computePayment } from '../services/calc';
import { buildDetail } from '../services/documents';
import { getSettings } from '../services/settings';
import { markPaid, statusLabel } from '../services/workflow';
import { badRequest } from '../errors';
import { requireRole } from '../middleware/auth';
import { intParam, str } from './util';

const r = Router();

r.get('/', async (req, res) => {
  const params: unknown[] = [];
  const [vis, vp] = visibilityClause(req.user!, 1);
  params.push(...vp);
  const where = [vis];
  const status = str(req.query.status);
  if (status) { params.push(status); where.push(`d.status = $${params.length}`); }
  const q = str(req.query.q);
  if (q) { params.push(`%${q}%`); where.push(`(d.objet ILIKE $${params.length} OR d.number ILIKE $${params.length} OR m.number ILIKE $${params.length})`); }
  const rows = await query<any>(
    `SELECT d.id, d.number, d.objet, d.dp_date, d.status, d.montant_total, d.acompte_paye, d.reste_a_payer, d.created_at,
       m.id AS memo_id, m.number AS memo_number, p.number AS po_number, s.raison_sociale AS supplier_name, u.full_name AS requester_name,
       bl.code AS budget_code
     FROM payment_requests d JOIN memos m ON m.id=d.memo_id LEFT JOIN purchase_orders p ON p.id=d.po_id
     LEFT JOIN suppliers s ON s.id=d.supplier_id JOIN users u ON u.id=d.requester_id LEFT JOIN budget_lines bl ON bl.id=d.budget_line_id
     WHERE ${where.join(' AND ')} ORDER BY d.created_at DESC LIMIT 500`,
    params,
  );
  res.json(rows.map((x) => ({ ...x, status_label: statusLabel('DP', x.status) })));
});

r.get('/:id', async (req, res) => {
  const ctx = await loadDoc('DP', intParam(req));
  assertView(req.user!, ctx);
  res.json(await buildDetail(req.user!, ctx));
});

export const PAYMENT_MODES = ['ESPECES', 'CARTE', 'CHEQUE', 'MVOLA', 'VIREMENT', 'ECHANGE'] as const;
export const ANNEXES = ['MEMORANDUM', 'BON_COMMANDE', 'FACTURE', 'PROFORMA', 'CONTRAT', 'BL'] as const;

const dpSchema = z.object({
  dp_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  supplier_id: z.number().int().nullish(),
  montant_total: z.coerce.number().min(0),
  acompte_paye: z.coerce.number().min(0).default(0),
  annexes: z.array(z.enum(ANNEXES)).default([]),
  payment_modes: z.array(z.enum(PAYMENT_MODES)).default([]),
  ordre_de: z.string().max(255).nullish(),
  payment_reference: z.string().max(190).nullish(),
  observation: z.string().max(5000).nullish(),
  amount_change_reason: z.string().max(2000).nullish(),
});

r.put('/:id', async (req, res) => {
  const id = intParam(req);
  const b = dpSchema.parse(req.body);
  const s = await getSettings();
  await tx(async (db) => {
    const ctx = await loadDoc('DP', id, db, true);
    assertEdit(req.user!, ctx);
    const d = ctx.doc;
    // Le prestataire est repris du BC lorsqu'il existe
    const supplier_id = d.po_id ? d.supplier_id : b.supplier_id ?? null;
    if (supplier_id && !(await one('SELECT 1 FROM suppliers WHERE id=$1', [supplier_id], db))) throw badRequest('Prestataire invalide.');
    const p = computePayment(b.montant_total, b.acompte_paye);
    if (p.acompte_superieur) throw badRequest("L'acompte déjà payé ne peut pas être supérieur au montant total de la prestation.");
    const annexes = [...new Set(b.annexes)];
    const canDate = (s.allow_date_edit_roles ?? []).includes(req.user!.role);
    const next = {
      dp_date: canDate && b.dp_date ? b.dp_date : d.dp_date, supplier_id, montant_total: p.montant_total, acompte_paye: p.acompte_paye,
      reste_a_payer: p.reste_a_payer, annexes, payment_modes: [...new Set(b.payment_modes)], ordre_de: b.ordre_de ?? null,
      payment_reference: b.payment_reference ?? null, observation: b.observation ?? null, amount_change_reason: b.amount_change_reason ?? null,
      to_label: s.de_name, copy_label: s.daf_name,
    };
    await query(
      `UPDATE payment_requests SET dp_date=$2, supplier_id=$3, montant_total=$4, acompte_paye=$5, reste_a_payer=$6, annexes=$7,
         payment_modes=$8, ordre_de=$9, payment_reference=$10, observation=$11, amount_change_reason=$12, to_label=$13, copy_label=$14,
         updated_at=NOW() WHERE id=$1`,
      [id, next.dp_date, next.supplier_id, next.montant_total, next.acompte_paye, next.reste_a_payer, JSON.stringify(next.annexes),
       JSON.stringify(next.payment_modes), next.ordre_de, next.payment_reference, next.observation, next.amount_change_reason, next.to_label, next.copy_label],
      db,
    );
    const changes = diff(d, next, Object.keys(next));
    if (changes.montant_total) await audit(req, 'DP_MONTANT_MODIFIE', 'DP', id, { ...changes.montant_total, autorise: d.authorized_amount, motif: next.amount_change_reason }, db);
    if (Object.keys(changes).length) await audit(req, 'DP_MODIFICATION', 'DP', id, changes, db);
  });
  res.json({ ok: true });
});

r.post('/:id/pay', requireRole('DAF', 'ADMIN'), async (req, res) => {
  const b = z.object({ reference: z.string().max(190).optional() }).parse(req.body ?? {});
  await markPaid(req, intParam(req), b.reference);
  res.json({ ok: true });
});

export default r;
