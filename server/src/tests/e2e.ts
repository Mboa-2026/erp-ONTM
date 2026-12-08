/* eslint-disable no-console */
import { AddressInfo } from 'net';
import { pool, query } from '../db';
import { migrate } from '../db/migrate';
import { computePayment, computePo, computeMemoItems } from '../services/calc';
import { config } from '../config';

let base = '';
let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, cond: unknown, extra?: unknown) {
  if (cond) { passed++; console.log(`  ✔ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✘ ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); }
}

async function api(token: string | null, method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ct = res.headers.get('content-type') ?? '';
  const data = ct.includes('json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data: data as any, ct };
}

async function upload(token: string, type: string, id: number, category: string, name: string, content: Buffer, mime: string) {
  const fd = new FormData();
  fd.append('category', category);
  fd.append('file', new Blob([new Uint8Array(content)], { type: mime }), name);
  const res = await fetch(`${base}/api/attachments/${type}/${id}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
  return { status: res.status, data: await res.json() };
}

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

async function main() {
  console.log(`\n=== Tests ERP ONTM (schéma isolé : ${config.dbSchema}) ===\n`);
  await pool.query(`DROP SCHEMA IF EXISTS ${config.dbSchema} CASCADE`);
  await migrate(() => undefined);
  const app = (await import('../index')).default;
  const server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    // ---------------- Calculs ----------------
    console.log('Calculs automatiques et arrondis');
    const mi = computeMemoItems([{ designation: 'a', quantity: 3, unit_price: 333333.33 }]);
    check('Mémo : 3 × 333 333,33 arrondi MGA = 1 000 000', mi.total === 1000000, mi);
    const po = computePo({ items: [{ designation: 'x', quantity: 2, unit_price: 500, discount_pct: 10 }], tax_rate: 20, other_fees: 10, acompte: 100, currency: 'EUR' });
    check('BC : brut 1000, remise 100, net 900, taxe 180, TTC 1090, solde 990',
      po.gross_total === 1000 && po.discount_total === 100 && po.subtotal === 900 && po.tax_amount === 180 && po.total_ttc === 1090 && po.solde === 990, po);
    const po2 = computePo({ items: [{ designation: 'x', quantity: 3, unit_price: 0.335, discount_pct: 0 }], tax_rate: 20, other_fees: 0, acompte: 0, currency: 'USD' });
    check('BC USD : arrondi au centime (3 × 0,335 = 1,01)', po2.subtotal === 1.01, po2);
    const p0 = computePayment(0, 0);
    check('DP : montant nul → pourcentages à 0 (pas de division par zéro)', p0.pct_acompte === 0 && p0.pct_reste === 0 && p0.pct_total === 0, p0);
    const p1 = computePayment(1000000, 250000);
    check('DP : reste = total − acompte ; % acompte 25 ; % solde 75', p1.reste_a_payer === 750000 && p1.pct_acompte === 25 && p1.pct_reste === 75, p1);
    check('DP : acompte supérieur au total détecté', computePayment(100, 150).acompte_superieur === true);

    // ---------------- Comptes & rôles ----------------
    console.log('\nComptes, inscription et rôles');
    const adminLogin = await api(null, 'POST', '/api/auth/login', { email: config.admin.email, password: config.admin.password });
    check('Connexion administrateur', adminLogin.status === 200, adminLogin.data);
    const A = adminLogin.data.token;
    const bad = await api(null, 'POST', '/api/auth/login', { email: config.admin.email, password: 'mauvais' });
    check('Mot de passe incorrect refusé (401)', bad.status === 401);

    const mk = async (role: string, name: string) => {
      const email = `${role.toLowerCase()}.${name}@test.mg`;
      const r = await api(A, 'POST', '/api/users', { email, full_name: `${role} ${name}`, role, active: true, password: 'Test@2026' });
      if (r.status !== 201) throw new Error('création user ' + JSON.stringify(r.data));
      const l = await api(null, 'POST', '/api/auth/login', { email, password: 'Test@2026' });
      return { id: l.data.user.id as number, token: l.data.token as string };
    };
    const dem = await mk('DEMANDEUR', 'rakoto');
    const dir = await mk('DIRECTEUR', 'rabe');
    const dir2 = await mk('DIRECTEUR', 'autre');
    const rpm = await mk('RPM', 'rasoa');
    const daf = await mk('DAF', 'joel');
    const de = await mk('DE', 'directeur');
    const reg = await api(null, 'POST', '/api/auth/register', { full_name: 'Inscrit Test', email: 'inscrit@test.mg', password: 'Inscrit@2026' });
    check('Inscription publique → rôle Demandeur', reg.status === 201 && reg.data.user.role === 'DEMANDEUR', reg.data);
    const other = { token: reg.data.token as string, id: reg.data.user.id as number };
    check('Inscription avec e-mail existant refusée', (await api(null, 'POST', '/api/auth/register', { full_name: 'X', email: 'inscrit@test.mg', password: 'Inscrit@2026' })).status === 400);
    check('Demandeur : accès gestion des utilisateurs refusé (403)', (await api(dem.token, 'GET', '/api/users')).status === 403);
    check('Demandeur : modification des paramètres refusée (403)', (await api(dem.token, 'PUT', '/api/settings', { de_name: 'X' })).status === 403);
    check('DAF : modification du nom du DE refusée (réservée admin)', (await api(daf.token, 'PUT', '/api/settings', { de_name: 'X' })).status === 403);
    check('Requête sans jeton refusée (401)', (await api(null, 'GET', '/api/memos')).status === 401);

    // ---------------- Référentiels ----------------
    console.log('\nRéférentiels (budget, fournisseurs)');
    const tree = (await api(A, 'GET', '/api/budget/tree')).data as any[];
    const line = tree.flatMap((c) => c.lines).find((l: any) => l.code === 'V3.4.4');
    const line2 = tree.flatMap((c) => c.lines).find((l: any) => l.code === 'V4.2.2');
    check('Référentiel budgétaire importé (V3.4.4 Salon ITM)', !!line);
    const upd = await api(daf.token, 'PUT', `/api/budget/lines/${line.id}`, { ...line, budget_previsionnel: 10000000 });
    check('DAF : budget prévisionnel modifié', upd.status === 200, upd.data);
    const sup = await api(daf.token, 'POST', '/api/suppliers', { raison_sociale: 'SARL Test Print', address: 'Antananarivo', phone: '034 00 000 00', email: 'contact@print.mg', nif: '123', stat: '456', bank_details: 'BNI 0000 1111' });
    check('DAF : fournisseur créé', sup.status === 201, sup.data);
    const supD = (await api(dem.token, 'GET', '/api/suppliers')).data.find((s: any) => s.id === sup.data.id);
    const supF = (await api(daf.token, 'GET', '/api/suppliers')).data.find((s: any) => s.id === sup.data.id);
    check('Coordonnées bancaires masquées pour le demandeur', supD && supD.bank_details === undefined);
    check('Coordonnées bancaires visibles pour la DAF', supF && supF.bank_details === 'BNI 0000 1111');
    check('Demandeur : création fournisseur refusée', (await api(dem.token, 'POST', '/api/suppliers', { raison_sociale: 'X' })).status === 403);

    // ---------------- Scénario OUI ----------------
    console.log('\nScénario passation de marchés = OUI');
    const memoBody = {
      directeur_id: dir.id, objet: 'Participation Salon ITM 2026', budget_line_id: line.id,
      description: 'Stand ONTM au salon ITM', impacts: 'Visibilité de la destination', has_procurement: true,
      items: [{ designation: 'Impression kakemonos', quantity: 2, unit_price: 500 }], wizard_step: 3,
    };
    const m1 = await api(dem.token, 'POST', '/api/memos', memoBody);
    check('Demandeur : création du mémorandum (brouillon)', m1.status === 201, m1.data);
    const M = m1.data.id;
    const m1d = (await api(dem.token, 'GET', `/api/memos/${M}`)).data;
    check('Demandeur renseigné automatiquement', m1d.requester.id === dem.id);
    check('À : DE ONTM repris des paramètres', m1d.doc.to_label === 'DE ONTM');
    check('Code budgétaire repris du volet', m1d.budget.code === 'V3.4.4');
    check('Total articles calculé côté serveur (1000)', Number(m1d.doc.total_amount) === 1000);
    let s = await api(dem.token, 'POST', `/api/workflow/memos/${M}/submit`);
    check('Soumission bloquée sans les 3 proformas', s.status === 400 && /proformas/.test(s.data.error), s.data);
    const fake = await upload(dem.token, 'memos', M, 'PROFORMA', 'faux.pdf', Buffer.from('MZ not a pdf'), 'application/pdf');
    check('Fichier au contenu falsifié refusé', fake.status === 400, fake.data);
    const exe = await upload(dem.token, 'memos', M, 'PROFORMA', 'virus.exe', Buffer.from('MZ'), 'application/octet-stream');
    check('Extension non autorisée refusée', exe.status === 400, exe.data);
    let attId = 0;
    for (let i = 1; i <= 3; i++) {
      const u = await upload(dem.token, 'memos', M, 'PROFORMA', `proforma${i}.pdf`, PDF, 'application/pdf');
      attId = u.data.id;
      if (u.status !== 201) check('upload proforma', false, u.data);
    }
    check('3 proformas PDF téléversées', attId > 0);
    check('Autre demandeur : accès au mémorandum refusé', (await api(other.token, 'GET', `/api/memos/${M}`)).status === 403);
    check('Autre demandeur : téléchargement pièce jointe refusé', (await api(other.token, 'GET', `/api/attachments/file/${attId}`)).status === 403);
    check('Demandeur : téléchargement de sa pièce jointe OK', (await api(dem.token, 'GET', `/api/attachments/file/${attId}`)).status === 200);
    check('Pièce jointe inaccessible sans authentification', (await api(null, 'GET', `/api/attachments/file/${attId}`)).status === 401);

    s = await api(dem.token, 'POST', `/api/workflow/memos/${M}/submit`);
    check('Mémorandum soumis', s.status === 200, s.data);
    let md = (await api(dem.token, 'GET', `/api/memos/${M}`)).data;
    check('Numéro unique généré (MEMO-AAAA-0001)', /^MEMO-\d{4}-0001$/.test(md.doc.number), md.doc.number);
    check('Circuit Directeur → RPM → DAF → DE', JSON.stringify(md.doc.circuit) === '["DIRECTEUR","RPM","DAF","DE"]', md.doc.circuit);
    check('Modification après soumission refusée', (await api(dem.token, 'PUT', `/api/memos/${M}`, memoBody)).status === 403);
    const notifDir = await query("SELECT * FROM notifications WHERE user_id=$1 AND entity_type='MEMO' AND entity_id=$2", [dir.id, M]);
    check('Notification au directeur de rattachement à la soumission', notifDir.length === 1);
    check('Demandeur ne peut pas valider sa propre demande', (await api(dem.token, 'POST', `/api/workflow/memos/${M}/decision`, { decision: 'VALIDE' })).status === 403);
    check('Autre directeur (non désigné) refusé', (await api(dir2.token, 'POST', `/api/workflow/memos/${M}/decision`, { decision: 'VALIDE' })).status === 403);
    check('RPM ne peut pas court-circuiter le directeur', (await api(rpm.token, 'POST', `/api/workflow/memos/${M}/decision`, { decision: 'VALIDE' })).status === 403);
    check('DE ne peut pas approuver sans validations préalables', (await api(de.token, 'POST', `/api/workflow/memos/${M}/decision`, { decision: 'VALIDE' })).status === 403);
    const pend = (await api(dir.token, 'GET', '/api/workflow/pending')).data;
    check('Validations en attente du directeur listées', pend.some((p: any) => p.type === 'MEMO' && p.id === M), pend);
    check('Directeur : validation', (await api(dir.token, 'POST', `/api/workflow/memos/${M}/decision`, { decision: 'VALIDE', observation: 'OK' })).status === 200);
    check('Double décision sur la même étape impossible', (await api(dir.token, 'POST', `/api/workflow/memos/${M}/decision`, { decision: 'VALIDE' })).status === 403);
    check('Retour sans motif refusé', (await api(rpm.token, 'POST', `/api/workflow/memos/${M}/decision`, { decision: 'RETOUR' })).status === 400);
    check('RPM : retour au demandeur avec motif', (await api(rpm.token, 'POST', `/api/workflow/memos/${M}/decision`, { decision: 'RETOUR', observation: 'Préciser les quantités' })).status === 200);
    md = (await api(dem.token, 'GET', `/api/memos/${M}`)).data;
    check('Statut « Retourné pour correction »', md.doc.status === 'RETOURNE');
    const nRet = await query("SELECT * FROM notifications WHERE user_id=$1 AND entity_id=$2 AND body LIKE '%Préciser les quantités%'", [dem.id, M]);
    check('Demandeur notifié avec le motif', nRet.length >= 1);
    const corr = await api(dem.token, 'PUT', `/api/memos/${M}`, { ...memoBody, items: [{ designation: 'Impression kakemonos', quantity: 4, unit_price: 500 }] });
    check('Correction par le demandeur', corr.status === 200, corr.data);
    check('Nouvelle soumission', (await api(dem.token, 'POST', `/api/workflow/memos/${M}/submit`)).status === 200);
    md = (await api(dem.token, 'GET', `/api/memos/${M}`)).data;
    check('Nouveau cycle tracé (cycle 2, historique conservé)', md.doc.cycle === 2 && md.validations.length === 2, { cycle: md.doc.cycle, v: md.validations.length });
    for (const [u, n] of [[dir, 'Directeur'], [rpm, 'RPM'], [daf, 'DAF'], [de, 'DE']] as const) {
      const r = await api(u.token, 'POST', `/api/workflow/memos/${M}/decision`, { decision: 'VALIDE', observation: `Validé ${n}` });
      check(`${n} : validation du mémorandum`, r.status === 200, r.data);
    }
    md = (await api(dem.token, 'GET', `/api/memos/${M}`)).data;
    check('Mémorandum approuvé', md.doc.status === 'APPROUVE');
    check('Bon de commande généré automatiquement', md.purchase_orders.length === 1);
    const B = md.purchase_orders[0].id;
    let bd = (await api(dem.token, 'GET', `/api/bcs/${B}`)).data;
    check('BC : objet, directeur et articles repris du mémorandum', bd.doc.objet === memoBody.objet && bd.doc.directeur_id === dir.id && bd.doc.items[0].quantity === 4, bd.doc);
    check('BC : préparateur = demandeur', bd.doc.preparer_id === dem.id);

    const bcBody = {
      supplier_id: sup.data.id, currency: 'EUR', objet: memoBody.objet, proforma_number: 'PF-2026-12', objectif: 'Dépense', bailleur: 'Fonds propres ONTM',
      tax_label: 'TVA 20%', tax_rate: 50, items: [{ designation: 'Impression kakemonos', quantity: 2, unit_price: 500, discount_pct: 10 }],
      other_fees: 10, acompte: 100, observations: 'Livraison au stand',
    };
    check('BC : enregistrement', (await api(dem.token, 'PUT', `/api/bcs/${B}`, bcBody)).status === 200);
    bd = (await api(dem.token, 'GET', `/api/bcs/${B}`)).data;
    check('BC : taux de taxe imposé par le référentiel (20 % et non 50 %)', Number(bd.doc.tax_rate) === 20, bd.doc.tax_rate);
    check('BC : totaux calculés (TTC 1090 EUR, solde 990)', Number(bd.doc.total_ttc) === 1090 && Number(bd.doc.solde) === 990, bd.doc);
    check('BC : acompte > total refusé', (await api(dem.token, 'PUT', `/api/bcs/${B}`, { ...bcBody, acompte: 5000 })).status === 400);
    check('BC : soumission', (await api(dem.token, 'POST', `/api/workflow/bcs/${B}/submit`)).status === 200);
    for (const [u, n] of [[dir, 'Directeur'], [rpm, 'RPM'], [daf, 'DAF']] as const) {
      const r = await api(u.token, 'POST', `/api/workflow/bcs/${B}/decision`, { decision: 'VALIDE' });
      check(`${n} : validation du BC`, r.status === 200, r.data);
    }
    bd = (await api(dem.token, 'GET', `/api/bcs/${B}`)).data;
    check('BC validé', bd.doc.status === 'APPROUVE' && /^BC-\d{4}-0001$/.test(bd.doc.number), bd.doc);
    check('BC validé non modifiable', (await api(dem.token, 'PUT', `/api/bcs/${B}`, bcBody)).status === 403);
    check('Historique des modifications du BC conservé', bd.audit.some((a: any) => a.action === 'BC_MODIFICATION'));
    check('DP générée automatiquement', bd.payment_requests.length === 1);
    const D = bd.payment_requests[0].id;
    let dd = (await api(dem.token, 'GET', `/api/dps/${D}`)).data;
    check('DP : montant repris du BC converti (1090 EUR × 5000 = 5 450 000 MGA)', Number(dd.doc.montant_total) === 5450000, dd.doc.montant_total);
    check('DP : acompte (500 000) et reste (4 950 000) repris', Number(dd.doc.acompte_paye) === 500000 && Number(dd.doc.reste_a_payer) === 4950000);
    check('DP : n° mémo, n° BC, code budgétaire, prestataire repris', dd.memo.number === md.doc.number && dd.po.number === bd.doc.number && dd.budget.code === 'V3.4.4' && dd.supplier.id === sup.data.id);
    check('DP : copie DAF ONTM – Joël ANDRIAMAHENINA', /Joël ANDRIAMAHENINA/.test(dd.doc.copy_label));
    check('DP : pourcentages (acompte 9,17 % ; solde 90,83 %)', dd.payment.pct_acompte === 9.17 && dd.payment.pct_reste === 90.83, dd.payment);
    const dpBody = { montant_total: 5450000, acompte_paye: 500000, annexes: ['MEMORANDUM', 'BON_COMMANDE', 'FACTURE', 'PROFORMA'], payment_modes: ['VIREMENT'], ordre_de: 'SARL Test Print', payment_reference: '', observation: '' };
    check('DP : enregistrement', (await api(dem.token, 'PUT', `/api/dps/${D}`, dpBody)).status === 200);
    s = await api(dem.token, 'POST', `/api/workflow/dps/${D}/submit`);
    check('DP : soumission bloquée sans facture jointe', s.status === 400 && /FACTURE/.test(s.data.error), s.data);
    await upload(dem.token, 'dps', D, 'FACTURE', 'facture.pdf', PDF, 'application/pdf');
    check('DP : acompte > montant refusé', (await api(dem.token, 'PUT', `/api/dps/${D}`, { ...dpBody, acompte_paye: 9000000 })).status === 400);
    await api(dem.token, 'PUT', `/api/dps/${D}`, { ...dpBody, montant_total: 6000000 });
    s = await api(dem.token, 'POST', `/api/workflow/dps/${D}/submit`);
    check('DP : montant modifié sans justification bloqué', s.status === 400 && /justification/.test(s.data.error), s.data);
    await api(dem.token, 'PUT', `/api/dps/${D}`, { ...dpBody, montant_total: 6000000, amount_change_reason: 'Frais de transport supplémentaires' });
    check('DP : soumission', (await api(dem.token, 'POST', `/api/workflow/dps/${D}/submit`)).status === 200);
    check('DP : directeur valide', (await api(dir.token, 'POST', `/api/workflow/dps/${D}/decision`, { decision: 'VALIDE' })).status === 200);
    const nDaf = await query("SELECT * FROM notifications WHERE user_id=$1 AND entity_type='DP' AND entity_id=$2", [daf.id, D]);
    check('DAF notifiée après validation du directeur', nDaf.length >= 1);
    let r = await api(daf.token, 'POST', `/api/workflow/dps/${D}/decision`, { decision: 'VALIDE' });
    check('DAF : dépassement du montant autorisé bloqué sans dérogation', r.status === 400 && r.data.details?.needsDerogation, r.data);
    r = await api(daf.token, 'POST', `/api/workflow/dps/${D}/decision`, { decision: 'VALIDE', derogation: true, observation: 'Dérogation accordée : frais justifiés' });
    check('DAF : validation avec dérogation tracée', r.status === 200, r.data);
    const nDe = await query("SELECT * FROM notifications WHERE user_id=$1 AND entity_type='DP' AND entity_id=$2", [de.id, D]);
    check('DE notifié après validation de la DAF', nDe.length >= 1);
    r = await api(de.token, 'POST', `/api/workflow/dps/${D}/decision`, { decision: 'VALIDE', observation: 'Bon pour paiement' });
    check('DE : approbation finale', r.status === 200, r.data);
    dd = (await api(dem.token, 'GET', `/api/dps/${D}`)).data;
    check('Statut « Approuvée par le DE »', dd.status_label === 'Approuvée par le DE');
    check('Date d\'approbation DE enregistrée automatiquement', !!dd.doc.approved_at && !!dd.circuit[2].date);
    check('Dérogation enregistrée sur la DP', dd.doc.derogation_amount === true && dd.doc.derogation_by === daf.id);
    let bs = (await api(A, 'GET', '/api/budget/status')).data.find((b: any) => b.budget_line_id === line.id);
    check('Budget engagé = 6 000 000 ; disponible = 4 000 000', bs.engage === 6000000 && bs.disponible === 4000000, bs);
    check('Demandeur ne peut pas marquer payé', (await api(dem.token, 'POST', `/api/dps/${D}/pay`, {})).status === 403);
    check('DAF : DP marquée payée', (await api(daf.token, 'POST', `/api/dps/${D}/pay`, { reference: 'VIR-001' })).status === 200);
    bs = (await api(A, 'GET', '/api/budget/status')).data.find((b: any) => b.budget_line_id === line.id);
    check('Paiement tracé, sans double déduction (engagé 6 M, payé 6 M)', bs.engage === 6000000 && bs.paye === 6000000 && bs.disponible === 4000000, bs);

    // ---------------- Impression ----------------
    console.log('\nImpression PDF');
    for (const [t, id] of [['memos', M], ['bcs', B], ['dps', D]] as const) {
      const p = await api(dem.token, 'GET', `/api/pdf/${t}/${id}`);
      const head = Buffer.from(p.data as ArrayBuffer).subarray(0, 4).toString();
      check(`PDF ${t} généré (A4)`, p.status === 200 && p.ct.includes('pdf') && head === '%PDF', { status: p.status, ct: p.ct });
    }
    check('PDF refusé à un utilisateur non autorisé', (await api(other.token, 'GET', `/api/pdf/memos/${M}`)).status === 403);

    // ---------------- Scénario NON ----------------
    console.log('\nScénario passation de marchés = NON (bénéficiaires)');
    const m2 = await api(dem.token, 'POST', '/api/memos', {
      directeur_id: dir.id, objet: 'Indemnités eductour national', budget_line_id: line2.id, description: 'Eductour', impacts: 'Connaissance produits',
      has_procurement: false, beneficiaries: [{ name: 'Guide A', amount: 150000, observation: '' }, { name: 'Guide B', amount: 250000.6, observation: 'Chauffeur' }], wizard_step: 3,
    });
    const M2 = m2.data.id;
    let m2d = (await api(dem.token, 'GET', `/api/memos/${M2}`)).data;
    check('Total bénéficiaires calculé (400 001 MGA arrondi)', Number(m2d.doc.total_amount) === 400001, m2d.doc.total_amount);
    check('Soumission', (await api(dem.token, 'POST', `/api/workflow/memos/${M2}/submit`)).status === 200);
    m2d = (await api(dem.token, 'GET', `/api/memos/${M2}`)).data;
    check('Circuit sans RPM (pas de passation)', JSON.stringify(m2d.doc.circuit) === '["DIRECTEUR","DAF","DE"]', m2d.doc.circuit);
    await api(dir.token, 'POST', `/api/workflow/memos/${M2}/decision`, { decision: 'VALIDE' });
    r = await api(daf.token, 'POST', `/api/workflow/memos/${M2}/decision`, { decision: 'VALIDE' });
    check('Contrôle budgétaire : budget insuffisant bloque la DAF', r.status === 400 && /Budget insuffisant/.test(r.data.error), r.data);
    r = await api(daf.token, 'POST', `/api/workflow/memos/${M2}/decision`, { decision: 'VALIDE', derogation: true, observation: 'Budget à réallouer' });
    check('Dérogation budgétaire accordée et tracée', r.status === 200, r.data);
    check('DE : approbation (dérogation déjà accordée)', (await api(de.token, 'POST', `/api/workflow/memos/${M2}/decision`, { decision: 'VALIDE' })).status === 200);
    m2d = (await api(dem.token, 'GET', `/api/memos/${M2}`)).data;
    check('Pas de BC ; DP générée directement', m2d.purchase_orders.length === 0 && m2d.payment_requests.length === 1);
    const D2 = m2d.payment_requests[0].id;
    const d2 = (await api(dem.token, 'GET', `/api/dps/${D2}`)).data;
    check('DP : montant = total des bénéficiaires', Number(d2.doc.montant_total) === 400001);
    await api(dem.token, 'PUT', `/api/dps/${D2}`, { montant_total: 400001, acompte_paye: 0, annexes: ['MEMORANDUM'], payment_modes: ['ESPECES', 'MVOLA'], ordre_de: 'Bénéficiaires eductour' });
    const s2 = await api(dem.token, 'POST', `/api/workflow/dps/${D2}/submit`);
    check('DP sans facture : annexe obligatoire FACTURE exigée', s2.status === 400 && /FACTURE/.test(s2.data.error), s2.data);
    await upload(dem.token, 'dps', D2, 'FACTURE', 'etat.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]), 'image/png');
    await api(dem.token, 'PUT', `/api/dps/${D2}`, { montant_total: 400001, acompte_paye: 0, annexes: ['MEMORANDUM', 'FACTURE'], payment_modes: ['ESPECES', 'MVOLA'], ordre_de: 'Bénéficiaires eductour' });
    check('DP (PNG accepté) soumise', (await api(dem.token, 'POST', `/api/workflow/dps/${D2}/submit`)).status === 200);
    await api(dir.token, 'POST', `/api/workflow/dps/${D2}/decision`, { decision: 'VALIDE' });
    await api(daf.token, 'POST', `/api/workflow/dps/${D2}/decision`, { decision: 'VALIDE', derogation: true, observation: 'Budget à réallouer' });
    r = await api(de.token, 'POST', `/api/workflow/dps/${D2}/decision`, { decision: 'REFUSE', observation: 'Activité reportée' });
    check('DE : refus avec motif', r.status === 200, r.data);
    const d2b = (await api(dem.token, 'GET', `/api/dps/${D2}`)).data;
    check('Statut « Refusé »', d2b.doc.status === 'REFUSE');
    const nRef = await query("SELECT * FROM notifications WHERE user_id=$1 AND entity_type='DP' AND entity_id=$2 AND body LIKE '%Activité reportée%'", [dem.id, D2]);
    check('Demandeur notifié du refus avec le motif', nRef.length === 1);
    check('Refus : correction puis resoumission possible', (await api(dem.token, 'POST', `/api/workflow/dps/${D2}/submit`)).status === 200);

    // ---------------- Réouverture ----------------
    console.log('\nRéouverture contrôlée');
    check('Réouverture refusée aux non-administrateurs', (await api(daf.token, 'POST', `/api/workflow/bcs/${B}/reopen`, { reason: 'Correction' })).status === 403);
    check('Réouverture BC bloquée si la DP aval est engagée', (await api(A, 'POST', `/api/workflow/bcs/${B}/reopen`, { reason: 'Correction fournisseur' })).status === 409);

    // ---------------- Notifications & audit ----------------
    console.log('\nNotifications et journal d\'audit');
    const emails = await query<any>('SELECT email_status, COUNT(*)::int n FROM notifications GROUP BY email_status');
    await new Promise((res) => setTimeout(res, 300));
    const emails2 = await query<any>("SELECT COUNT(*)::int n FROM notifications WHERE email_status='SIMULE'");
    check('E-mails journalisés (SMTP non configuré → statut SIMULE)', emails2[0].n > 0, emails);
    const sample = await query<any>("SELECT body, link FROM notifications WHERE entity_type='MEMO' LIMIT 1");
    check('E-mail : numéro, objet, statut, intervenant et lien', /Numéro/.test(sample[0].body) && /Objet/.test(sample[0].body) && /Statut/.test(sample[0].body) && /Intervenant/.test(sample[0].body) && sample[0].link.startsWith('/memos/'));
    const audits = await query<any>('SELECT DISTINCT action FROM audit_logs');
    const acts = audits.map((a) => a.action);
    check('Journal d\'audit : soumissions, décisions, dérogations, paiements', ['SOUMISSION', 'DECISION_VALIDE', 'DECISION_RETOUR', 'DEROGATION', 'PAIEMENT', 'PIECE_AJOUT'].every((a) => acts.includes(a)), acts);
    const dash = await api(dem.token, 'GET', '/api/dashboard');
    check('Tableau de bord : indicateurs calculés', dash.status === 200 && dash.data.kpis.total_memos === 2, dash.data.kpis);
    const dashOther = await api(other.token, 'GET', '/api/dashboard');
    check('Tableau de bord : un autre demandeur ne voit pas ces demandes', dashOther.data.kpis.total_memos === 0);
    const dashDaf = await api(daf.token, 'GET', '/api/dashboard?status=PAYE');
    check('Tableau de bord : filtre par statut', dashDaf.data.recent.length === 1 && dashDaf.data.recent[0].dp_id === D, dashDaf.data.recent.length);
  } finally {
    server.close();
    await pool.query(`DROP SCHEMA IF EXISTS ${config.dbSchema} CASCADE`);
    await pool.end();
  }
  console.log(`\nRésultat : ${passed} réussis, ${failed} échoués`);
  if (failed) { console.log('Échecs :\n - ' + failures.join('\n - ')); process.exit(1); }
}

main().catch(async (e) => {
  console.error('ERREUR FATALE', e);
  try { await pool.query(`DROP SCHEMA IF EXISTS ${config.dbSchema} CASCADE`); } catch { /* */ }
  process.exit(1);
});
