import { Db, one, pool, query } from '../db';
import { AuthUser, EntityType, Role } from '../types';
import { DocContext, GLOBAL_VIEW_ROLES } from './access';
import { availableActions, financialChecks, ROLE_LABELS, statusLabel, validationHistory } from './workflow';
import { computePayment } from './calc';
import { getSettings } from './settings';

const BANK_ROLES: Role[] = ['ADMIN', 'DAF'];

async function userName(id: number | null, db: Db) {
  if (!id) return null;
  return one<any>('SELECT id, full_name, email, job_title FROM users WHERE id=$1', [id], db);
}

export async function budgetLineInfo(id: number | null, db: Db = pool) {
  if (!id) return null;
  return one<any>(
    `SELECT bl.id, bl.code, bl.label, c.name AS category, c.id AS category_id FROM budget_lines bl
     JOIN budget_categories c ON c.id = bl.category_id WHERE bl.id=$1`,
    [id],
    db,
  );
}

/** État de chaque étape du circuit pour le cycle courant. */
function circuitView(doc: any, history: any[]) {
  const circuit: Role[] = doc.circuit ?? [];
  return circuit.map((role, i) => {
    const v = history.find((h) => h.cycle === doc.cycle && h.step_index === i && h.decision !== 'REOUVERT');
    let state: string = 'A_VENIR';
    if (v) state = v.decision;
    else if (['SOUMIS', 'EN_COURS'].includes(doc.status) && doc.current_step === i) state = 'EN_ATTENTE';
    return {
      step: i, role, role_label: ROLE_LABELS[role], state,
      user: v ? v.full_name : null, observation: v?.observation ?? null, date: v?.created_at ?? null, derogation: v?.derogation ?? false,
    };
  });
}

export async function buildDetail(user: AuthUser, ctx: DocContext, db: Db = pool) {
  const { type, doc, memo } = ctx;
  const s = await getSettings(db);
  const [requester, directeur, budget, history, attachments, audit] = await Promise.all([
    userName(ctx.requesterId, db),
    userName(ctx.directeurId, db),
    budgetLineInfo(doc.budget_line_id ?? memo.budget_line_id, db),
    validationHistory(type, doc.id, db),
    query<any>(
      `SELECT a.id, a.category, a.original_name, a.mime_type, a.size_bytes, a.created_at, u.full_name AS uploaded_by_name
       FROM attachments a JOIN users u ON u.id=a.uploaded_by WHERE a.entity_type=$1 AND a.entity_id=$2 ORDER BY a.created_at`,
      [type, doc.id],
      db,
    ),
    query<any>(
      `SELECT l.id, l.action, l.details, l.created_at, u.full_name FROM audit_logs l LEFT JOIN users u ON u.id=l.user_id
       WHERE l.entity_type=$1 AND l.entity_id=$2 ORDER BY l.created_at DESC LIMIT 100`,
      [type, doc.id],
      db,
    ),
  ]);

  let supplier = null;
  if (doc.supplier_id) {
    supplier = await one<any>('SELECT * FROM suppliers WHERE id=$1', [doc.supplier_id], db);
    if (supplier && !BANK_ROLES.includes(user.role)) delete supplier.bank_details;
  }

  // Liens du dossier : mémo → BC → DP
  const pos = await query<any>('SELECT id, number, status, total_ttc, currency, created_at FROM purchase_orders WHERE memo_id=$1 ORDER BY id', [memo.id], db);
  const dps = await query<any>('SELECT id, number, status, montant_total, created_at FROM payment_requests WHERE memo_id=$1 ORDER BY id', [memo.id], db);
  const memoProformas = type !== 'MEMO'
    ? await query<any>(
        `SELECT a.id, a.category, a.original_name, a.mime_type, a.size_bytes, a.created_at FROM attachments a
         WHERE a.entity_type='MEMO' AND a.entity_id=$1 ORDER BY a.created_at`,
        [memo.id],
        db,
      )
    : [];

  const actions = availableActions(user, ctx);
  let financial = null;
  if (['DAF', 'DE', 'ADMIN'].includes(user.role) || actions.canDecide) {
    const fc = await financialChecks(ctx, db);
    financial = { amount_mga: fc.amount, budget: fc.budget, issues: fc.issues, budget_insufficient: fc.budgetInsufficient, amount_exceeded: fc.amountExceeded, control: fc.control };
  }

  const extra: Record<string, unknown> = {};
  if (type === 'BC') {
    extra.preparer = await userName(doc.preparer_id, db);
    extra.replaced = doc.replaced_po_id ? await one('SELECT id, number FROM purchase_orders WHERE id=$1', [doc.replaced_po_id], db) : null;
  }
  if (type === 'DP') {
    extra.po = doc.po_id ? await one<any>('SELECT id, number, currency, total_ttc, acompte, solde, tax_rate FROM purchase_orders WHERE id=$1', [doc.po_id], db) : null;
    extra.payment = computePayment(doc.montant_total, doc.acompte_paye);
    extra.derogation_user = await userName(doc.derogation_by, db);
  }

  return {
    type,
    doc,
    status_label: statusLabel(type, doc.status),
    requester,
    directeur,
    budget,
    supplier,
    memo: { id: memo.id, number: memo.number, status: memo.status, objet: memo.objet, has_procurement: memo.has_procurement, total_amount: memo.total_amount, memo_date: memo.memo_date },
    purchase_orders: pos,
    payment_requests: dps,
    attachments,
    memo_attachments: memoProformas,
    validations: history,
    circuit: circuitView(doc, history),
    audit,
    actions,
    financial,
    settings: { de_name: s.de_name, daf_name: s.daf_name },
    ...extra,
  };
}

/** Requête de base de la liste des dossiers (un dossier = un mémorandum et ses BC/DP). */
export function dossierBaseSql() {
  return `
    SELECT m.id AS memo_id, m.number AS memo_number, m.objet, m.memo_date, m.status AS memo_status, m.total_amount AS memo_amount,
      m.requester_id, ru.full_name AS requester_name, m.directeur_id, du.full_name AS directeur_name,
      bl.id AS budget_line_id, bl.code AS budget_code, bl.label AS budget_label, c.id AS category_id, c.name AS category,
      po.id AS po_id, po.number AS po_number, po.status AS po_status, po.total_ttc AS po_total, po.currency AS po_currency,
      dp.id AS dp_id, dp.number AS dp_number, dp.status AS dp_status, dp.montant_total AS dp_total,
      dp.acompte_paye AS dp_acompte, dp.reste_a_payer AS dp_reste,
      m.created_at, GREATEST(m.updated_at, COALESCE(po.updated_at, m.updated_at), COALESCE(dp.updated_at, m.updated_at)) AS last_update
    FROM memos m
    JOIN users ru ON ru.id = m.requester_id
    LEFT JOIN users du ON du.id = m.directeur_id
    LEFT JOIN budget_lines bl ON bl.id = m.budget_line_id
    LEFT JOIN budget_categories c ON c.id = bl.category_id
    LEFT JOIN LATERAL (SELECT * FROM purchase_orders p WHERE p.memo_id = m.id ORDER BY p.id DESC LIMIT 1) po ON TRUE
    LEFT JOIN LATERAL (SELECT * FROM payment_requests d WHERE d.memo_id = m.id ORDER BY d.id DESC LIMIT 1) dp ON TRUE
  `;
}

/** Étape et statut courants d'un dossier. */
export function dossierStage(r: any) {
  if (r.dp_id) return { stage: 'DP', stage_label: 'Demande de paiement', status: r.dp_status, status_label: statusLabel('DP', r.dp_status), amount: Number(r.dp_total) };
  if (r.po_id) return { stage: 'BC', stage_label: 'Bon de commande', status: r.po_status, status_label: statusLabel('BC', r.po_status), amount: Number(r.memo_amount) };
  return { stage: 'MEMO', stage_label: 'Mémorandum', status: r.memo_status, status_label: statusLabel('MEMO', r.memo_status), amount: Number(r.memo_amount) };
}

export const canSeeAll = (u: AuthUser) => GLOBAL_VIEW_ROLES.includes(u.role);
export type { EntityType };
