/**
 * Désinstallation : par défaut, AUCUNE donnée n'est supprimée.
 * Suppression réelle uniquement avec : npm run db:uninstall -- --confirm-delete-all-data
 */
import fs from 'fs';
import { pool } from '../db';
import { config } from '../config';

const TABLES = ['budget_movements', 'validations', 'attachments', 'notifications', 'audit_logs', 'payment_requests', 'purchase_orders', 'memos', 'suppliers', 'budget_lines', 'budget_categories', 'counters', 'settings', 'users'];

async function main() {
  if (!process.argv.includes('--confirm-delete-all-data')) {
    console.log('Désinstallation protégée : aucune donnée supprimée.');
    console.log('Les données (base "' + config.db.database + '" et dossier ' + config.uploadDir + ') sont conservées.');
    console.log('Pour TOUT supprimer définitivement : npm run db:uninstall -- --confirm-delete-all-data');
    return;
  }
  await pool.query(`DROP TABLE IF EXISTS ${TABLES.join(', ')} CASCADE`);
  if (process.argv.includes('--with-files')) {
    for (const f of fs.readdirSync(config.uploadDir)) if (f !== '.gitkeep') fs.unlinkSync(`${config.uploadDir}/${f}`);
    console.log('Pièces jointes supprimées.');
  }
  console.log('Tables ERP ONTM supprimées.');
}
main().then(() => pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
