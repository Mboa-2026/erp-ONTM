/**
 * Jeu de données de démonstration (FACULTATIF, désactivé par défaut).
 * Lancement explicite : npm run db:demo
 * Crée un compte par rôle (mot de passe : Demo@2026), des fournisseurs, des budgets prévisionnels
 * et quelques dossiers à différentes étapes, en passant par le vrai moteur de workflow.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Request } from 'express';
import { one, pool, query } from '../db';
import { config } from '../config';
import { migrate } from './migrate';
import { decide, submitDoc } from '../services/workflow';
import { computePo } from '../services/calc';

const PASSWORD = 'Demo@2026';
const fakeReq = (u: any) => ({ user: { id: u.id, email: u.email, full_name: u.full_name, role: u.role }, ip: '127.0.0.1' }) as unknown as Request;

async function user(email: string, full_name: string, role: string, job_title: string) {
  const ex = await one<any>('SELECT * FROM users WHERE email=$1', [email]);
  if (ex) return ex;
  return one<any>(
    `INSERT INTO users (email, password_hash, full_name, role, job_title) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [email, await bcrypt.hash(PASSWORD, 12), full_name, role, job_title],
  );
}

function fakePdf(): string {
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const name = crypto.randomBytes(20).toString('hex') + '.pdf';
  fs.writeFileSync(path.join(config.uploadDir, name), '%PDF-1.4\n% Document de démonstration ERP ONTM\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  return name;
}

async function attach(type: string, id: number, category: string, label: string, by: number) {
  await query(
    `INSERT INTO attachments (entity_type, entity_id, category, original_name, stored_name, mime_type, size_bytes, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,'application/pdf',80,$6)`,
    [type, id, category, label, fakePdf(), by],
  );
}

async function main() {
  await migrate(() => undefined);
  if (await one("SELECT 1 FROM users WHERE email='demandeur@demo.ontm.mg'")) {
    console.log('Données de démonstration déjà présentes.');
    return;
  }
  const dem = await user('demandeur@demo.ontm.mg', 'Hery RAKOTO', 'DEMANDEUR', 'Chargé de promotion');
  const dem2 = await user('demandeur2@demo.ontm.mg', 'Fanja RASOA', 'DEMANDEUR', 'Chargée de communication');
  const dir = await user('directeur@demo.ontm.mg', 'Tiana RABE', 'DIRECTEUR', 'Directeur Marketing');
  await user('directeur2@demo.ontm.mg', 'Mamy RANDRIA', 'DIRECTEUR', 'Directeur Administratif');
  const rpm = await user('rpm@demo.ontm.mg', 'Nirina RAZAFY', 'RPM', 'Responsable Passation de Marché');
  const daf = await user('daf@demo.ontm.mg', 'Joël ANDRIAMAHENINA', 'DAF', 'Directeur Administratif et Financier');
  const de = await user('de@demo.ontm.mg', 'Directeur Exécutif ONTM', 'DE', 'Directeur Exécutif');

  // Budgets prévisionnels sur les lignes de dépenses
  await query(`UPDATE budget_lines bl SET budget_previsionnel = (50 + (bl.id * 37) % 200) * 1000000
               FROM budget_categories c WHERE c.id = bl.category_id AND c.kind='DEPENSE' AND bl.budget_previsionnel = 0`);

  const sups = [
    ['SARL Imprimerie Nationale Print', 'Rivo ANDRIA', 'Lot II M 45 Analakely, Antananarivo', '034 11 222 33', 'contact@print.mg', '4001234567', '18111 11 2010 0 00123', 'BOA – 00009 05000 12345678901 23'],
    ['Madagascar Events & Stands', 'Lova RAHARI', 'Ivandry, Antananarivo', '032 44 555 66', 'info@mes.mg', '4007654321', '73101 11 2015 0 00456', 'BNI – 00005 00001 98765432101 11'],
    ['Air Travel Services', 'Sitraka RAMA', 'Ankorondrano, Antananarivo', '033 77 888 99', 'booking@ats.mg', '4009988776', '79110 11 2018 0 00789', 'BFV – 00008 00002 11223344556 07'],
  ];
  const supIds: number[] = [];
  for (const s of sups) {
    const r = await one<any>(
      `INSERT INTO suppliers (raison_sociale, contact_name, address, phone, email, nif, stat, bank_details) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, s,
    );
    supIds.push(r.id);
  }
  const line = async (code: string) => (await one<any>('SELECT id FROM budget_lines WHERE code=$1 ORDER BY id LIMIT 1', [code]))!.id;
  const s = await one<any>("SELECT value FROM settings WHERE key='de_name'");

  const memo = async (u: any, objet: string, code: string, has: boolean, items: any[], bens: any[] = []) => {
    const total = has ? items.reduce((a, i) => a + i.quantity * i.unit_price, 0) : bens.reduce((a, b) => a + b.amount, 0);
    const rows = items.map((i) => ({ ...i, total: i.quantity * i.unit_price }));
    const r = await one<any>(
      `INSERT INTO memos (requester_id, directeur_id, to_label, objet, budget_line_id, description, impacts, has_procurement, items, beneficiaries, total_amount, wizard_step)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,3) RETURNING id`,
      [u.id, dir.id, s?.value ?? 'DE ONTM', objet, await line(code),
       `Organisation de l'activité « ${objet} » conformément au plan marketing de la destination.`,
       'Renforcement de la visibilité de Madagascar auprès des marchés émetteurs et des professionnels.',
       has, JSON.stringify(rows), JSON.stringify(bens), total],
    );
    if (has) for (let i = 1; i <= 3; i++) await attach('MEMO', r.id, 'PROFORMA', `Proforma ${i} – ${objet}.pdf`, u.id);
    return r.id as number;
  };
  const validateAll = async (type: 'MEMO' | 'BC' | 'DP', id: number, users: any[]) => {
    for (const u of users) await decide(fakeReq(u), type, id, { decision: 'VALIDE', observation: 'Avis favorable', derogation: true });
  };

  // 1. Dossier complet payé : ITM (avec passation)
  const m1 = await memo(dem, 'Stand ONTM au Salon ITM 2026', 'V3.4.4', true, [
    { designation: 'Conception et montage du stand 36 m²', quantity: 1, unit_price: 12000000 },
    { designation: 'Impression kakemonos et brochures', quantity: 500, unit_price: 8000 },
  ]);
  await submitDoc(fakeReq(dem), 'MEMO', m1);
  await validateAll('MEMO', m1, [dir, rpm, daf, de]);
  const bc1 = await one<any>('SELECT * FROM purchase_orders WHERE memo_id=$1', [m1]);
  const c1 = computePo({ items: bc1.items.map((i: any) => ({ ...i, discount_pct: 5 })), tax_rate: 20, other_fees: 250000, acompte: 3000000, currency: 'MGA' });
  await query(
    `UPDATE purchase_orders SET supplier_id=$2, tax_label='TVA 20%', tax_rate=20, items=$3, subtotal=$4, discount_total=$5, tax_amount=$6, other_fees=$7,
       total_ttc=$8, acompte=$9, solde=$10, proforma_number='PF-ITM-2026-001' WHERE id=$1`,
    [bc1.id, supIds[1], JSON.stringify(c1.items), c1.subtotal, c1.discount_total, c1.tax_amount, c1.other_fees, c1.total_ttc, c1.acompte, c1.solde],
  );
  await submitDoc(fakeReq(dem), 'BC', bc1.id);
  await validateAll('BC', bc1.id, [dir, rpm, daf]);
  const dp1 = await one<any>('SELECT * FROM payment_requests WHERE memo_id=$1', [m1]);
  await attach('DP', dp1.id, 'FACTURE', 'Facture MES-2026-118.pdf', dem.id);
  await query(`UPDATE payment_requests SET annexes=$2, payment_modes='["VIREMENT"]', ordre_de='Madagascar Events & Stands' WHERE id=$1`,
    [dp1.id, JSON.stringify(['MEMORANDUM', 'BON_COMMANDE', 'PROFORMA', 'FACTURE'])]);
  await submitDoc(fakeReq(dem), 'DP', dp1.id);
  await validateAll('DP', dp1.id, [dir, daf, de]);

  // 2. Dossier sans passation (bénéficiaires) : DP en attente DAF
  const m2 = await memo(dem2, 'Eductour national – région Diana', 'V4.1.1', false, [], [
    { name: 'Guide régional – Nosy Be', amount: 600000, observation: '3 jours' },
    { name: 'Transport 4x4', amount: 1500000, observation: '' },
  ]);
  await submitDoc(fakeReq(dem2), 'MEMO', m2);
  await validateAll('MEMO', m2, [dir, daf, de]);
  const dp2 = await one<any>('SELECT * FROM payment_requests WHERE memo_id=$1', [m2]);
  await attach('DP', dp2.id, 'FACTURE', 'Etat des indemnités.pdf', dem2.id);
  await query(`UPDATE payment_requests SET annexes='["MEMORANDUM","FACTURE"]', payment_modes='["MVOLA","ESPECES"]', ordre_de='Bénéficiaires eductour' WHERE id=$1`, [dp2.id]);
  await submitDoc(fakeReq(dem2), 'DP', dp2.id);
  await validateAll('DP', dp2.id, [dir]);

  // 3. Mémorandum en attente RPM
  const m3 = await memo(dem, 'Campagne influenceurs Gen Z', 'V1.5.1', true, [{ designation: 'Contrats influenceurs nationaux', quantity: 4, unit_price: 1800000 }]);
  await submitDoc(fakeReq(dem), 'MEMO', m3);
  await validateAll('MEMO', m3, [dir]);

  // 4. Mémorandum retourné pour correction
  const m4 = await memo(dem2, 'Vidéo institutionnelle ONTM', 'V2.7.1', true, [{ designation: 'Production vidéo 3 min', quantity: 1, unit_price: 25000000 }]);
  await submitDoc(fakeReq(dem2), 'MEMO', m4);
  await decide(fakeReq(dir), 'MEMO', m4, { decision: 'RETOUR', observation: 'Merci de joindre le scénario et de revoir le budget.' });

  // 5. Brouillon
  await memo(dem, 'Fournitures de bureau T1', 'FACFB', true, [{ designation: 'Ramettes A4', quantity: 50, unit_price: 28000 }]);

  console.log('✔ Données de démonstration créées. Comptes (mot de passe : ' + PASSWORD + ') :');
  for (const e of ['demandeur', 'demandeur2', 'directeur', 'directeur2', 'rpm', 'daf', 'de']) console.log(`   - ${e}@demo.ontm.mg`);
}

main().then(() => new Promise((r) => setTimeout(r, 800))).then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
