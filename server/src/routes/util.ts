import { Request } from 'express';
import { badRequest } from '../errors';
import { EntityType } from '../types';

export function intParam(req: Request, name = 'id'): number {
  const v = Number(req.params[name]);
  if (!Number.isInteger(v) || v <= 0) throw badRequest('Identifiant invalide.');
  return v;
}

export function entityFromPath(p: string): EntityType {
  const map: Record<string, EntityType> = { memos: 'MEMO', bcs: 'BC', dps: 'DP', MEMO: 'MEMO', BC: 'BC', DP: 'DP' };
  const t = map[p];
  if (!t) throw badRequest('Type de document invalide.');
  return t;
}

export const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
