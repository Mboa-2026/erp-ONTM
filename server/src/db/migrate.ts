/**
 * Installation / mise à jour de la base : crée les tables, les paramètres par défaut,
 * le référentiel budgétaire et le compte administrateur. Idempotent (peut être relancé).
 */
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { pool, query, tx } from '../db';
import { config } from '../config';
import { BUDGET_SEED, DEFAULT_SETTINGS } from './budgetData';

export async function migrate(log = console.log) {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  if (config.dbSchema) await pool.query(`CREATE SCHEMA IF NOT EXISTS ${config.dbSchema}`);
  await pool.query(sql);
  log('✔ Tables créées / vérifiées');

  await tx(async (db) => {
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      await query('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING', [key, JSON.stringify(value)], db);
    }
    log('✔ Paramètres par défaut');

    const existing = await query<{ n: number }>('SELECT COUNT(*)::int AS n FROM budget_lines', [], db);
    if (existing[0].n === 0) {
      let order = 0;
      for (const cat of BUDGET_SEED) {
        order++;
        const c = await query<{ id: number }>(
          `INSERT INTO budget_categories (name, kind, sort_order) VALUES ($1,$2,$3)
           ON CONFLICT (name) DO UPDATE SET kind = EXCLUDED.kind RETURNING id`,
          [cat.name, cat.kind, order * 10],
          db,
        );
        let lo = 0;
        for (const [code, label] of cat.lines) {
          lo++;
          await query(
            `INSERT INTO budget_lines (category_id, code, label, sort_order) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
            [c[0].id, code, label, lo],
            db,
          );
        }
      }
      log('✔ Référentiel budgétaire ONTM importé');
    } else log('• Référentiel budgétaire déjà présent (non modifié)');

    const admin = await query('SELECT 1 FROM users WHERE lower(email)=lower($1)', [config.admin.email], db);
    if (!admin.length) {
      await query(
        `INSERT INTO users (email, password_hash, full_name, role, job_title) VALUES ($1,$2,$3,'ADMIN','Administrateur')`,
        [config.admin.email.toLowerCase(), await bcrypt.hash(config.admin.password, 12), config.admin.name],
        db,
      );
      log(`✔ Administrateur créé : ${config.admin.email}`);
    } else log('• Administrateur déjà présent');
  });
}

if (require.main === module) {
  migrate()
    .then(() => { console.log('Installation terminée.'); return pool.end(); })
    .catch((e) => { console.error('Échec de l\'installation :', e.message); process.exit(1); });
}
