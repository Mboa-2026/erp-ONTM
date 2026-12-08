import { Db, pool, query } from '../db';
import { DEFAULT_SETTINGS } from '../db/budgetData';

export async function getSettings(db: Db = pool): Promise<Record<string, any>> {
  const rows = await query<{ key: string; value: unknown }>('SELECT key, value FROM settings', [], db);
  const out: Record<string, any> = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export async function getSetting<T = any>(key: string, db: Db = pool): Promise<T> {
  const s = await getSettings(db);
  return s[key] as T;
}

export async function setSetting(key: string, value: unknown, userId: number | null, db: Db = pool) {
  await query(
    `INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [key, JSON.stringify(value), userId],
    db,
  );
}
