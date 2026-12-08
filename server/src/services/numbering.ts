import { Db, one } from '../db';

/** Numéro unique séquentiel par type et par année : MEMO-2026-0001 (verrouillé par la transaction). */
export async function nextNumber(prefix: 'MEMO' | 'BC' | 'DP', db: Db): Promise<string> {
  const year = new Date().getFullYear();
  const name = `${prefix}-${year}`;
  const row = await one<{ value: number }>(
    `INSERT INTO counters (name, value) VALUES ($1, 1)
     ON CONFLICT (name) DO UPDATE SET value = counters.value + 1 RETURNING value`,
    [name],
    db,
  );
  return `${name}-${String(row!.value).padStart(4, '0')}`;
}
