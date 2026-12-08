import { Db, one, pool } from '../db';
import { forbidden, notFound } from '../errors';
import { AuthUser, EntityType, Role } from '../types';

export const TABLES: Record<EntityType, string> = { MEMO: 'memos', BC: 'purchase_orders', DP: 'payment_requests' };
export const PREFIX_PATH: Record<EntityType, string> = { MEMO: '/memos', BC: '/bcs', DP: '/dps' };
export const LABELS: Record<EntityType, string> = { MEMO: 'Mémorandum', BC: 'Bon de commande', DP: 'Demande de paiement' };

/** Rôles qui voient l'ensemble des dossiers. */
export const GLOBAL_VIEW_ROLES: Role[] = ['ADMIN', 'DAF', 'DE', 'RPM'];

export interface DocContext {
  type: EntityType;
  doc: any;
  memo: any;
  ownerId: number; // personne autorisée à modifier (demandeur / préparateur)
  requesterId: number; // demandeur du dossier (mémorandum)
  directeurId: number | null;
}

/** Charge un document avec son mémorandum d'origine. forUpdate = verrou ligne (transactions). */
export async function loadDoc(type: EntityType, id: number, db: Db = pool, forUpdate = false): Promise<DocContext> {
  const lock = forUpdate ? ' FOR UPDATE' : '';
  const doc = await one<any>(`SELECT * FROM ${TABLES[type]} WHERE id = $1${lock}`, [id], db);
  if (!doc) throw notFound(`${LABELS[type]} introuvable.`);
  const memo = type === 'MEMO' ? doc : await one<any>('SELECT * FROM memos WHERE id = $1', [doc.memo_id], db);
  const ownerId = type === 'BC' ? doc.preparer_id : doc.requester_id;
  const directeurId = type === 'BC' ? doc.directeur_id ?? memo.directeur_id : memo.directeur_id;
  return { type, doc, memo, ownerId, requesterId: memo.requester_id, directeurId };
}

export function canView(user: AuthUser, ctx: DocContext): boolean {
  if (GLOBAL_VIEW_ROLES.includes(user.role)) return true;
  if (ctx.ownerId === user.id || ctx.requesterId === user.id) return true;
  if (user.role === 'DIRECTEUR' && ctx.directeurId === user.id) return true;
  return false;
}

export function assertView(user: AuthUser, ctx: DocContext) {
  if (!canView(user, ctx)) throw forbidden();
}

export const EDITABLE_STATUSES = ['BROUILLON', 'RETOURNE', 'REFUSE'];

export function canEdit(user: AuthUser, ctx: DocContext): boolean {
  return EDITABLE_STATUSES.includes(ctx.doc.status) && (ctx.ownerId === user.id || ctx.requesterId === user.id);
}

export function assertEdit(user: AuthUser, ctx: DocContext) {
  if (!canEdit(user, ctx)) {
    throw forbidden(
      EDITABLE_STATUSES.includes(ctx.doc.status)
        ? 'Seul le demandeur peut modifier ce document.'
        : 'Ce document est soumis ou validé : il ne peut plus être modifié (procédure de réouverture requise).',
    );
  }
}

/**
 * Fragment SQL de visibilité appliqué sur l'alias du mémorandum (m).
 * Retourne [clause, params] ; $idx est le prochain index de paramètre.
 */
export function visibilityClause(user: AuthUser, idx: number): [string, unknown[]] {
  if (GLOBAL_VIEW_ROLES.includes(user.role)) return ['TRUE', []];
  if (user.role === 'DIRECTEUR') return [`(m.requester_id = $${idx} OR m.directeur_id = $${idx})`, [user.id]];
  return [`m.requester_id = $${idx}`, [user.id]];
}
