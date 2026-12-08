import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db';
import { requireRole } from '../middleware/auth';
import { decide, reopenDoc, ROLE_LABELS, statusLabel, submitDoc } from '../services/workflow';
import { entityFromPath, intParam } from './util';
import { Role } from '../types';

const r = Router();

/** Documents en attente d'une décision de l'utilisateur connecté. */
r.get('/pending', async (req, res) => {
  const u = req.user!;
  if (!['DIRECTEUR', 'RPM', 'DAF', 'DE'].includes(u.role)) return res.json([]);
  const sql = (type: string, table: string, alias: string, dateCol: string, amountExpr: string, directeurExpr: string, ownerExpr: string) => `
    SELECT '${type}' AS type, ${alias}.id, ${alias}.number, ${alias}.objet, ${alias}.${dateCol} AS doc_date, ${alias}.status,
      ${alias}.submitted_at, ${amountExpr} AS amount, ru.full_name AS requester_name, ${alias}.circuit, ${alias}.current_step
    FROM ${table} ${alias} ${alias === 'm' ? '' : `JOIN memos m ON m.id = ${alias}.memo_id`} JOIN users ru ON ru.id = m.requester_id
    WHERE ${alias}.status IN ('SOUMIS','EN_COURS') AND (${alias}.circuit ->> ${alias}.current_step) = $1
      AND m.requester_id <> $2 AND ${ownerExpr} <> $2
      AND ($1 <> 'DIRECTEUR' OR ${directeurExpr} IS NULL OR ${directeurExpr} = $2)`;
  const rows = await query<any>(
    `${sql('MEMO', 'memos', 'm', 'memo_date', 'm.total_amount', 'm.directeur_id', 'm.requester_id')}
     UNION ALL ${sql('BC', 'purchase_orders', 'p', 'po_date', 'p.total_ttc', 'COALESCE(p.directeur_id, m.directeur_id)', 'p.preparer_id')}
     UNION ALL ${sql('DP', 'payment_requests', 'd', 'dp_date', 'd.montant_total', 'm.directeur_id', 'd.requester_id')}
     ORDER BY submitted_at ASC`,
    [u.role, u.id],
  );
  res.json(rows.map((x) => ({ ...x, status_label: statusLabel(x.type, x.status), step_label: ROLE_LABELS[x.circuit[x.current_step] as Role] })));
});

r.post('/:type/:id/submit', async (req, res) => {
  await submitDoc(req, entityFromPath(req.params.type as string), intParam(req));
  res.json({ ok: true });
});

r.post('/:type/:id/decision', async (req, res) => {
  const b = z
    .object({ decision: z.enum(['VALIDE', 'REFUSE', 'RETOUR']), observation: z.string().max(5000).optional(), derogation: z.boolean().optional() })
    .parse(req.body);
  await decide(req, entityFromPath(req.params.type as string), intParam(req), b);
  res.json({ ok: true });
});

r.post('/:type/:id/reopen', requireRole('ADMIN'), async (req, res) => {
  const b = z.object({ reason: z.string().max(2000) }).parse(req.body);
  await reopenDoc(req, entityFromPath(req.params.type as string), intParam(req), b.reason);
  res.json({ ok: true });
});

export default r;
