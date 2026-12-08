import { Request } from 'express';
import { Db, pool, query } from '../db';

export async function audit(
  req: Request | null,
  action: string,
  entityType: string | null,
  entityId: number | null,
  details: Record<string, unknown> = {},
  db: Db = pool,
) {
  await query(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip) VALUES ($1,$2,$3,$4,$5,$6)`,
    [req?.user?.id ?? null, action, entityType, entityId, JSON.stringify(details), req?.ip ?? null],
    db,
  );
}

/** Différences champ par champ, pour l'historique des modifications. */
export function diff(before: Record<string, any>, after: Record<string, any>, fields: string[]) {
  const changes: Record<string, { avant: unknown; apres: unknown }> = {};
  for (const f of fields) {
    const a = JSON.stringify(before?.[f] ?? null);
    const b = JSON.stringify(after?.[f] ?? null);
    if (a !== b) changes[f] = { avant: before?.[f] ?? null, apres: after?.[f] ?? null };
  }
  return changes;
}
