import { Request } from 'express';
import { PoolClient } from 'pg';
import { Db, one, query, tx } from '../db';
import { badRequest, conflict, forbidden } from '../errors';
import { AuthUser, EntityType, Role } from '../types';
import { DocContext, LABELS, PREFIX_PATH, TABLES, assertEdit, loadDoc } from './access';
import { audit } from './audit';
import { addMovement, budgetStatus, dpNetEngagement } from './budget';
import { computePayment, round } from './calc';
import { dispatchEmails, notify } from './mailer';
import { nextNumber } from './numbering';
import { getSettings } from './settings';

export const STATUS_LABELS: Record<string, string> = {
  BROUILLON: 'Brouillon',
  SOUMIS: 'Soumis – en attente de validation',
  EN_COURS: 'En cours de validation',
  RETOURNE: 'Retourné pour correction',
  REFUSE: 'Refusé',
  APPROUVE: 'Validé',
  PAYE: 'Payée',
};
export const statusLabel = (type: EntityType, s: string) =>
  type === 'DP' && s === 'APPROUVE' ? 'Approuvée par le DE' : STATUS_LABELS[s] ?? s;

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrateur',
  DEMANDEUR: 'Demandeur',
  DIRECTEUR: 'Directeur de rattachement',
  RPM: 'Responsable Passation de Marché',
  DAF: 'DAF',
  DE: 'Directeur Exécutif (DE)',
};

const ANNEX_WITH_FILE: Record<string, string> = { FACTURE: 'FACTURE', PROFORMA: 'PROFORMA', CONTRAT: 'CONTRAT', BL: 'BL' };

/** Montant du document converti en MGA (pour le contrôle budgétaire). */
export async function amountMGA(ctx: DocContext, db: Db): Promise<number> {
  if (ctx.type === 'MEMO') return Number(ctx.doc.total_amount);
  if (ctx.type === 'DP') return Number(ctx.doc.montant_total);
  const s = await getSettings(db);
  const rate = Number(s.exchange_rates?.[ctx.doc.currency] ?? 1);
  return round(Number(ctx.doc.total_ttc) * rate, 0);
}

async function buildCircuit(ctx: DocContext, db: Db): Promise<Role[]> {
  const s = await getSettings(db);
  const key = ctx.type === 'MEMO' ? 'circuit_memo' : ctx.type === 'BC' ? 'circuit_bc' : 'circuit_dp';
  let circuit: Role[] = (s[key] as Role[]) ?? [];
  const noProcurement = ctx.memo.has_procurement === false;
  if (noProcurement && s.skip_rpm_without_procurement) circuit = circuit.filter((r) => r !== 'RPM');
  if (!circuit.length) circuit = ['DE'];
  return circuit;
}

async function countAttachments(type: EntityType, id: number, category: string, db: Db) {
  const r = await one<{ n: number }>(
    'SELECT COUNT(*)::int AS n FROM attachments WHERE entity_type=$1 AND entity_id=$2 AND category=$3',
    [type, id, category],
    db,
  );
  return r?.n ?? 0;
}

/** Contrôle des champs obligatoires avant soumission. Retourne la liste des erreurs. */
export async function checkCompleteness(ctx: DocContext, db: Db): Promise<string[]> {
  const e: string[] = [];
  const d = ctx.doc;
  const s = await getSettings(db);
  if (ctx.type === 'MEMO') {
    if (!d.directeur_id) e.push('Directeur de rattachement obligatoire.');
    if (!String(d.objet).trim()) e.push('Objet obligatoire.');
    if (!d.budget_line_id) e.push('Volet / code budgétaire obligatoire.');
    if (!String(d.description).trim()) e.push("Description de l'activité obligatoire.");
    if (!String(d.impacts).trim()) e.push('Pertinence et impacts attendus obligatoires.');
    if (d.has_procurement === null || d.has_procurement === undefined) e.push('Indiquez si une passation de marchés est à effectuer (Oui / Non).');
    if (d.has_procurement === true) {
      const items = (d.items ?? []).filter((i: any) => i.designation && i.quantity > 0 && i.unit_price > 0);
      if (!items.length) e.push('Ajoutez au moins un article valide (désignation, quantité, prix unitaire).');
      const required = Number(s.required_proformas ?? 3);
      const n = await countAttachments('MEMO', d.id, 'PROFORMA', db);
      if (n < required) e.push(`${required} proformas obligatoires (${n} joint(s)).`);
    }
    if (d.has_procurement === false) {
      const b = (d.beneficiaries ?? []).filter((x: any) => x.name && x.amount > 0);
      if (!b.length) e.push('Ajoutez au moins un bénéficiaire avec un montant.');
    }
    if (!(Number(d.total_amount) > 0)) e.push('Le montant total doit être supérieur à zéro.');
  }
  if (ctx.type === 'BC') {
    if (!d.supplier_id) e.push('Fournisseur / prestataire obligatoire.');
    if (!String(d.objet).trim()) e.push('Objet obligatoire.');
    const items = (d.items ?? []).filter((i: any) => i.designation && i.quantity > 0 && i.unit_price > 0);
    if (!items.length) e.push('Ajoutez au moins un article valide.');
    if (!(Number(d.total_ttc) > 0)) e.push('Le total TTC doit être supérieur à zéro.');
    if (Number(d.acompte) > Number(d.total_ttc)) e.push("L'acompte ne peut pas dépasser le total TTC.");
  }
  if (ctx.type === 'DP') {
    if (!String(d.objet).trim()) e.push('Objet obligatoire.');
    if (!d.budget_line_id) e.push('Code budgétaire obligatoire.');
    if (!(Number(d.montant_total) > 0)) e.push('Le montant de la prestation doit être supérieur à zéro.');
    if (Number(d.acompte_paye) > Number(d.montant_total)) e.push("L'acompte déjà payé ne peut pas dépasser le montant total.");
    if (!(d.payment_modes ?? []).length) e.push('Sélectionnez au moins un mode de paiement.');
    if (!String(d.ordre_de ?? '').trim()) e.push('Le champ « À l\'ordre de » est obligatoire.');
    const annexes: string[] = d.annexes ?? [];
    const required: string[] = [...(s.dp_required_annexes ?? [])];
    if (d.po_id) required.push('BON_COMMANDE');
    for (const r of required) if (!annexes.includes(r)) e.push(`Annexe obligatoire non cochée : ${r.replace('_', ' ')}.`);
    for (const a of annexes) {
      const cat = ANNEX_WITH_FILE[a];
      if (!cat) continue;
      let n = await countAttachments('DP', d.id, cat, db);
      if (cat === 'PROFORMA') n += await countAttachments('MEMO', d.memo_id, 'PROFORMA', db);
      if (n === 0) e.push(`Annexe « ${a} » cochée mais aucun document joint.`);
    }
    if (Math.abs(Number(d.montant_total) - Number(d.authorized_amount)) > 0.5 && !String(d.amount_change_reason ?? '').trim())
      e.push('Le montant diffère du montant autorisé : justification de la modification obligatoire.');
  }
  return e;
}

async function validatorsFor(role: Role, ctx: DocContext, db: Db): Promise<number[]> {
  if (role === 'DIRECTEUR' && ctx.directeurId) return [ctx.directeurId];
  const rows = await query<{ id: number }>('SELECT id FROM users WHERE role=$1 AND active=TRUE', [role], db);
  return rows.map((r) => r.id).filter((id) => id !== ctx.requesterId);
}

function mailLines(ctx: DocContext, status: string, actor: string): [string, string][] {
  return [
    ['Document', LABELS[ctx.type]],
    ['Numéro', ctx.doc.number ?? '—'],
    ['Objet', ctx.doc.objet],
    ['Statut', statusLabel(ctx.type, status)],
    ['Intervenant', actor],
  ];
}

// ============================================================
// Soumission
// ============================================================
export async function submitDoc(req: Request, type: EntityType, id: number) {
  const user = req.user!;
  const notifIds = await tx(async (db) => {
    const ctx = await loadDoc(type, id, db, true);
    assertEdit(user, ctx);
    const errors = await checkCompleteness(ctx, db);
    if (errors.length) throw badRequest('Soumission impossible : ' + errors.join(' '), errors);
    const circuit = await buildCircuit(ctx, db);
    const resubmission = ctx.doc.status !== 'BROUILLON';
    let number = ctx.doc.number;
    if (!number) number = await nextNumber(type === 'MEMO' ? 'MEMO' : type, db);
    await query(
      `UPDATE ${TABLES[type]} SET number=$2, status='SOUMIS', circuit=$3, current_step=0,
        cycle = cycle + $4, submitted_at=NOW(), updated_at=NOW() WHERE id=$1`,
      [id, number, JSON.stringify(circuit), resubmission ? 1 : 0],
      db,
    );
    ctx.doc.number = number;
    await audit(req, resubmission ? 'RESOUMISSION' : 'SOUMISSION', type, id, { number, circuit }, db);
    const first = circuit[0];
    const ids = await notify(
      {
        userIds: await validatorsFor(first, ctx, db),
        subject: `[ERP ONTM] ${LABELS[type]} ${number} à valider`,
        message: `Un(e) ${LABELS[type].toLowerCase()} ${resubmission ? 'corrigé(e) a été resoumis(e)' : 'a été soumis(e)'} et attend votre validation (${ROLE_LABELS[first]}).`,
        lines: mailLines(ctx, 'SOUMIS', user.full_name),
        link: `${PREFIX_PATH[type]}/${id}`,
        entityType: type,
        entityId: id,
      },
      db,
    );
    return ids;
  });
  dispatchEmails(notifIds).catch((e) => console.error('[MAIL]', e));
}

// ============================================================
// Décision de validation
// ============================================================
export interface DecisionInput {
  decision: 'VALIDE' | 'REFUSE' | 'RETOUR';
  observation?: string;
  derogation?: boolean;
}

/** Contrôles financiers effectués à l'étape DAF (et DE) : budget disponible et dépassement du montant autorisé. */
export async function financialChecks(ctx: DocContext, db: Db) {
  const s = await getSettings(db);
  const issues: string[] = [];
  const amount = await amountMGA(ctx, db);
  const lineId = ctx.doc.budget_line_id ?? ctx.memo.budget_line_id;
  const budget = lineId ? await budgetStatus(lineId, db) : null;
  let budgetInsufficient = false;
  if (s.budget_control && budget && ctx.doc.status !== 'APPROUVE') {
    // L'engagement n'est créé qu'à l'approbation de la DP : on compare au disponible actuel.
    if (amount > budget.disponible) {
      budgetInsufficient = true;
      issues.push(
        `Budget insuffisant sur ${budget.code} : disponible ${budget.disponible.toLocaleString('fr-FR')} MGA, demandé ${amount.toLocaleString('fr-FR')} MGA.`,
      );
    }
  }
  let amountExceeded = false;
  if (ctx.type === 'DP' && Number(ctx.doc.montant_total) > Number(ctx.doc.authorized_amount) + 0.5) {
    amountExceeded = true;
    issues.push(
      `Le montant de la DP (${Number(ctx.doc.montant_total).toLocaleString('fr-FR')} MGA) dépasse le montant autorisé (${Number(ctx.doc.authorized_amount).toLocaleString('fr-FR')} MGA).`,
    );
  }
  return { amount, budget, budgetInsufficient, amountExceeded, issues, control: Boolean(s.budget_control) };
}

export async function decide(req: Request, type: EntityType, id: number, input: DecisionInput) {
  const user = req.user!;
  const observation = (input.observation ?? '').trim();
  if ((input.decision === 'REFUSE' || input.decision === 'RETOUR') && !observation)
    throw badRequest('Un motif est obligatoire en cas de refus ou de retour au demandeur.');

  const notifIds = await tx(async (db) => {
    const ctx = await loadDoc(type, id, db, true);
    const d = ctx.doc;
    if (!['SOUMIS', 'EN_COURS'].includes(d.status)) throw conflict("Ce document n'est pas en attente de validation.");
    const circuit: Role[] = d.circuit ?? [];
    const role = circuit[d.current_step];
    if (!role) throw conflict('Circuit de validation invalide.');
    if (user.role !== role) throw forbidden(`Cette étape doit être validée par : ${ROLE_LABELS[role]}.`);
    if (role === 'DIRECTEUR' && ctx.directeurId && ctx.directeurId !== user.id)
      throw forbidden("Seul le directeur de rattachement désigné peut valider cette étape.");
    if (user.id === ctx.requesterId || user.id === ctx.ownerId)
      throw forbidden('Vous ne pouvez pas valider votre propre demande.');

    let derogation = false;
    if (input.decision === 'VALIDE' && (role === 'DAF' || role === 'DE')) {
      const fc = await financialChecks(ctx, db);
      const blocking = (fc.budgetInsufficient && fc.control) || fc.amountExceeded;
      const already = blocking
        ? await one<any>(
            'SELECT 1 FROM validations WHERE entity_type=$1 AND entity_id=$2 AND cycle=$3 AND derogation=TRUE LIMIT 1',
            [type, id, d.cycle],
            db,
          )
        : null;
      if (blocking && !already) {
        {
          if (!input.derogation) throw badRequest(fc.issues.join(' ') + ' Cochez « Accorder une dérogation » et motivez-la pour valider.', { needsDerogation: true });
          if (observation.length < 5) throw badRequest('La dérogation doit être motivée dans les observations.');
          derogation = true;
          if (type === 'DP') {
            await query(
              `UPDATE payment_requests SET derogation_amount=$2, derogation_budget=$3, derogation_reason=$4, derogation_by=$5 WHERE id=$1`,
              [id, fc.amountExceeded, fc.budgetInsufficient, observation, user.id],
              db,
            );
          }
          await audit(req, 'DEROGATION', type, id, { issues: fc.issues, motif: observation }, db);
        }
      }
    }

    try {
      await query(
        `INSERT INTO validations (entity_type, entity_id, cycle, step_index, role, user_id, decision, observation, derogation)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [type, id, d.cycle, d.current_step, role, user.id, input.decision, observation || null, derogation],
        db,
      );
    } catch (e: any) {
      if (e?.code === '23505') throw conflict('Une décision a déjà été enregistrée pour cette étape.');
      throw e;
    }

    const link = `${PREFIX_PATH[type]}/${id}`;
    const ids: number[] = [];
    const base = { link, entityType: type, entityId: id };
    let newStatus: string;

    if (input.decision === 'VALIDE') {
      const isLast = d.current_step >= circuit.length - 1;
      if (isLast) {
        newStatus = 'APPROUVE';
        await query(`UPDATE ${TABLES[type]} SET status='APPROUVE', approved_at=NOW(), updated_at=NOW() WHERE id=$1`, [id], db);
        ids.push(...(await afterApproval(req, ctx, db)));
      } else {
        newStatus = 'EN_COURS';
        const next = circuit[d.current_step + 1];
        await query(`UPDATE ${TABLES[type]} SET status='EN_COURS', current_step=current_step+1, updated_at=NOW() WHERE id=$1`, [id], db);
        ids.push(
          ...(await notify(
            {
              ...base,
              userIds: await validatorsFor(next, ctx, db),
              subject: `[ERP ONTM] ${LABELS[type]} ${d.number} à valider`,
              message: `Validé par ${ROLE_LABELS[role]} (${user.full_name}). Votre validation est attendue (${ROLE_LABELS[next]}).`,
              lines: mailLines(ctx, 'EN_COURS', user.full_name),
            },
            db,
          )),
        );
        ids.push(
          ...(await notify(
            {
              ...base,
              userIds: [ctx.requesterId],
              subject: `[ERP ONTM] ${d.number} validé par ${ROLE_LABELS[role]}`,
              message: `Votre ${LABELS[type].toLowerCase()} a été validé(e) par ${ROLE_LABELS[role]} et transmis(e) à : ${ROLE_LABELS[next]}.`,
              lines: mailLines(ctx, 'EN_COURS', user.full_name),
            },
            db,
          )),
        );
      }
    } else {
      newStatus = input.decision === 'REFUSE' ? 'REFUSE' : 'RETOURNE';
      await query(`UPDATE ${TABLES[type]} SET status=$2, updated_at=NOW() WHERE id=$1`, [id, newStatus], db);
      ids.push(
        ...(await notify(
          {
            ...base,
            userIds: [ctx.requesterId, ctx.ownerId],
            subject: `[ERP ONTM] ${d.number} ${newStatus === 'REFUSE' ? 'refusé' : 'à corriger'}`,
            message: `${ROLE_LABELS[role]} (${user.full_name}) a ${newStatus === 'REFUSE' ? 'refusé' : 'retourné pour correction'} votre ${LABELS[type].toLowerCase()}.\nMotif : ${observation}\nVous pouvez corriger le document puis le soumettre à nouveau.`,
            lines: mailLines(ctx, newStatus, user.full_name),
          },
          db,
        )),
      );
    }
    await audit(req, `DECISION_${input.decision}`, type, id, { role, step: d.current_step, cycle: d.cycle, observation, derogation, nouveau_statut: newStatus }, db);
    return ids;
  });
  dispatchEmails(notifIds).catch((e) => console.error('[MAIL]', e));
}

// ============================================================
// Après approbation finale : passage automatique à l'étape suivante
// ============================================================
async function afterApproval(req: Request, ctx: DocContext, db: PoolClient): Promise<number[]> {
  const s = await getSettings(db);
  const memo = ctx.memo;
  const ids: number[] = [];
  const notifyOwner = async (type: EntityType, id: number, subject: string, message: string) =>
    ids.push(
      ...(await notify(
        {
          userIds: [ctx.requesterId],
          subject,
          message,
          lines: mailLines(ctx, 'APPROUVE', req.user!.full_name),
          link: `${PREFIX_PATH[type]}/${id}`,
          entityType: type,
          entityId: id,
        },
        db,
      )),
    );

  if (ctx.type === 'MEMO') {
    if (memo.has_procurement) {
      let po = await one<any>('SELECT id FROM purchase_orders WHERE memo_id=$1 ORDER BY id DESC LIMIT 1', [memo.id], db);
      if (!po) {
        const items = (memo.items ?? []).map((i: any) => ({
          designation: i.designation, quantity: i.quantity, unit_price: i.unit_price, discount_pct: 0,
          gross: i.total, discount: 0, net: i.total,
        }));
        po = await one<any>(
          `INSERT INTO purchase_orders (memo_id, preparer_id, directeur_id, objet, items, subtotal, total_ttc, solde, currency, objectif, bailleur)
           VALUES ($1,$2,$3,$4,$5,$6,$6,$6,'MGA',$7,$8) RETURNING id`,
          [memo.id, memo.requester_id, memo.directeur_id, memo.objet, JSON.stringify(items), memo.total_amount, (s.objectifs ?? [])[0] ?? null, (s.bailleurs ?? [])[0] ?? null],
          db,
        );
        await audit(req, 'CREATION_AUTO_BC', 'BC', po.id, { depuis_memo: memo.number }, db);
      }
      await notifyOwner('BC', po.id, `[ERP ONTM] Mémorandum ${memo.number} approuvé – Bon de commande à compléter`,
        'Votre mémorandum a été approuvé. Le bon de commande a été généré automatiquement à partir du mémorandum : complétez le fournisseur et les informations restantes puis soumettez-le.');
    } else {
      const dpId = await createOrRefreshDp(req, memo, null, db);
      await notifyOwner('DP', dpId, `[ERP ONTM] Mémorandum ${memo.number} approuvé – Demande de paiement à compléter`,
        'Votre mémorandum a été approuvé. La demande de paiement a été générée automatiquement : complétez les annexes et le mode de paiement puis soumettez-la.');
    }
  }

  if (ctx.type === 'BC') {
    const dpId = await createOrRefreshDp(req, memo, ctx.doc, db);
    await notifyOwner('DP', dpId, `[ERP ONTM] Bon de commande ${ctx.doc.number} validé – Demande de paiement à compléter`,
      'Votre bon de commande a été validé. La demande de paiement a été générée automatiquement à partir du mémorandum et du bon de commande.');
  }

  if (ctx.type === 'DP') {
    const dp = ctx.doc;
    const current = await dpNetEngagement(dp.id, db);
    const toEngage = round(Number(dp.montant_total) - current, 0);
    if (dp.budget_line_id && toEngage !== 0) {
      await addMovement(db, {
        lineId: dp.budget_line_id, type: toEngage > 0 ? 'ENGAGEMENT' : 'ANNULATION', amount: Math.abs(toEngage),
        dpId: dp.id, reference: dp.number, note: 'Approbation DE', userId: req.user!.id,
      });
    }
    ids.push(
      ...(await notify(
        {
          userIds: [ctx.requesterId],
          subject: `[ERP ONTM] Demande de paiement ${dp.number} approuvée par le DE`,
          message: 'Votre demande de paiement a reçu l\'approbation finale du Directeur Exécutif. Le paiement est autorisé.',
          lines: mailLines(ctx, 'APPROUVE', req.user!.full_name),
          link: `/dps/${dp.id}`, entityType: 'DP', entityId: dp.id,
        },
        db,
      )),
    );
    const dafs = await query<{ id: number }>("SELECT id FROM users WHERE role='DAF' AND active=TRUE", [], db);
    ids.push(
      ...(await notify(
        {
          userIds: dafs.map((u) => u.id),
          subject: `[ERP ONTM] DP ${dp.number} approuvée – paiement à effectuer`,
          message: 'La demande de paiement a été approuvée par le DE. Vous pouvez procéder au paiement puis la marquer comme payée.',
          lines: mailLines(ctx, 'APPROUVE', req.user!.full_name),
          link: `/dps/${dp.id}`, entityType: 'DP', entityId: dp.id,
        },
        db,
      )),
    );
  }
  return ids;
}

/** Crée (ou met à jour si encore en brouillon) la DP à partir du mémorandum et du BC. */
export async function createOrRefreshDp(req: Request, memo: any, po: any | null, db: PoolClient): Promise<number> {
  const s = await getSettings(db);
  const rate = po ? Number(s.exchange_rates?.[po.currency] ?? 1) : 1;
  const total = po ? round(Number(po.total_ttc) * rate, 0) : round(Number(memo.total_amount), 0);
  const acompte = po ? round(Number(po.acompte) * rate, 0) : 0;
  const p = computePayment(total, acompte);
  const supplier = po?.supplier_id ? await one<any>('SELECT raison_sociale FROM suppliers WHERE id=$1', [po.supplier_id], db) : null;
  const annexes = ['MEMORANDUM', ...(po ? ['BON_COMMANDE', 'PROFORMA'] : [])];
  const existing = await one<any>('SELECT id, status FROM payment_requests WHERE memo_id=$1 ORDER BY id DESC LIMIT 1', [memo.id], db);
  if (existing && existing.status !== 'BROUILLON') return existing.id;
  if (existing) {
    await query(
      `UPDATE payment_requests SET po_id=$2, supplier_id=$3, currency_source=$4, exchange_rate=$5, authorized_amount=$6,
        montant_total=$6, acompte_paye=$7, reste_a_payer=$8, objet=$9, budget_line_id=$10, updated_at=NOW() WHERE id=$1`,
      [existing.id, po?.id ?? null, po?.supplier_id ?? null, po?.currency ?? 'MGA', rate, p.montant_total, p.acompte_paye, p.reste_a_payer, memo.objet, memo.budget_line_id],
      db,
    );
    return existing.id;
  }
  const row = await one<any>(
    `INSERT INTO payment_requests (memo_id, po_id, requester_id, to_label, copy_label, objet, budget_line_id, supplier_id,
       currency_source, exchange_rate, authorized_amount, montant_total, acompte_paye, reste_a_payer, annexes, ordre_de)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13,$14,$15) RETURNING id`,
    [
      memo.id, po?.id ?? null, memo.requester_id, s.de_name, s.daf_name, memo.objet, memo.budget_line_id, po?.supplier_id ?? null,
      po?.currency ?? 'MGA', rate, p.montant_total, p.acompte_paye, p.reste_a_payer, JSON.stringify(annexes), supplier?.raison_sociale ?? null,
    ],
    db,
  );
  await audit(req, 'CREATION_AUTO_DP', 'DP', row.id, { depuis_memo: memo.number, depuis_bc: po?.number ?? null }, db);
  return row.id;
}

// ============================================================
// Réouverture (procédure de correction autorisée – administrateur)
// ============================================================
export async function reopenDoc(req: Request, type: EntityType, id: number, reason: string) {
  if (!reason || reason.trim().length < 5) throw badRequest('Le motif de réouverture est obligatoire.');
  const notifIds = await tx(async (db) => {
    const ctx = await loadDoc(type, id, db, true);
    const d = ctx.doc;
    if (['BROUILLON', 'RETOURNE'].includes(d.status)) throw conflict('Ce document est déjà modifiable.');
    if (d.status === 'PAYE') throw conflict('Une demande payée ne peut pas être rouverte.');
    // Bloquer si un document aval est déjà engagé dans le circuit
    if (type === 'MEMO') {
      const down = await one<any>(
        `SELECT 1 FROM purchase_orders WHERE memo_id=$1 AND status<>'BROUILLON' UNION ALL SELECT 1 FROM payment_requests WHERE memo_id=$1 AND status<>'BROUILLON' LIMIT 1`,
        [id], db,
      );
      if (down) throw conflict('Un BC ou une DP issu(e) de ce mémorandum est déjà soumis(e) : rouvrez d\'abord ces documents.');
    }
    if (type === 'BC') {
      const down = await one<any>(`SELECT 1 FROM payment_requests WHERE po_id=$1 AND status<>'BROUILLON'`, [id], db);
      if (down) throw conflict('La DP issue de ce BC est déjà soumise : rouvrez-la d\'abord.');
    }
    if (type === 'DP' && d.status === 'APPROUVE') {
      const engaged = await dpNetEngagement(id, db);
      if (engaged > 0 && d.budget_line_id)
        await addMovement(db, { lineId: d.budget_line_id, type: 'ANNULATION', amount: engaged, dpId: id, reference: d.number, note: `Réouverture : ${reason}`, userId: req.user!.id });
    }
    await query(
      `INSERT INTO validations (entity_type, entity_id, cycle, step_index, role, user_id, decision, observation)
       VALUES ($1,$2,$3,-1,$4,$5,'REOUVERT',$6)`,
      [type, id, d.cycle, req.user!.role, req.user!.id, reason],
      db,
    );
    await query(`UPDATE ${TABLES[type]} SET status='RETOURNE', approved_at=NULL, updated_at=NOW() WHERE id=$1`, [id], db);
    await audit(req, 'REOUVERTURE', type, id, { motif: reason, ancien_statut: d.status }, db);
    return notify(
      {
        userIds: [ctx.requesterId],
        subject: `[ERP ONTM] ${d.number} rouvert pour correction`,
        message: `Le document a été rouvert par ${req.user!.full_name}.\nMotif : ${reason}`,
        lines: mailLines(ctx, 'RETOURNE', req.user!.full_name),
        link: `${PREFIX_PATH[type]}/${id}`, entityType: type, entityId: id,
      },
      db,
    );
  });
  dispatchEmails(notifIds).catch((e) => console.error('[MAIL]', e));
}

/** La DAF enregistre le paiement effectif d'une DP approuvée. */
export async function markPaid(req: Request, id: number, reference: string | undefined) {
  await tx(async (db) => {
    const ctx = await loadDoc('DP', id, db, true);
    if (ctx.doc.status !== 'APPROUVE') throw conflict('Seule une demande approuvée par le DE peut être marquée payée.');
    await query(
      `UPDATE payment_requests SET status='PAYE', paid_at=NOW(), payment_reference=COALESCE(NULLIF($2,''), payment_reference), updated_at=NOW() WHERE id=$1`,
      [id, reference ?? ''],
      db,
    );
    if (ctx.doc.budget_line_id)
      await addMovement(db, { lineId: ctx.doc.budget_line_id, type: 'PAIEMENT', amount: Number(ctx.doc.montant_total), dpId: id, reference: ctx.doc.number, note: reference ? `Réf. ${reference}` : 'Paiement', userId: req.user!.id });
    await audit(req, 'PAIEMENT', 'DP', id, { reference }, db);
    const ids = await notify(
      {
        userIds: [ctx.requesterId],
        subject: `[ERP ONTM] DP ${ctx.doc.number} payée`,
        message: 'Le paiement de votre demande a été effectué.',
        lines: mailLines(ctx, 'PAYE', req.user!.full_name),
        link: `/dps/${id}`, entityType: 'DP', entityId: id,
      },
      db,
    );
    setImmediate(() => dispatchEmails(ids).catch(() => undefined));
  });
}

/** Ce que l'utilisateur peut faire sur le document (utilisé par l'interface ; le serveur revérifie toujours). */
export function availableActions(user: AuthUser, ctx: DocContext) {
  const d = ctx.doc;
  const circuit: Role[] = d.circuit ?? [];
  const stepRole = ['SOUMIS', 'EN_COURS'].includes(d.status) ? circuit[d.current_step] : undefined;
  const isOwner = ctx.ownerId === user.id || ctx.requesterId === user.id;
  const canDecide =
    !!stepRole && user.role === stepRole && !isOwner && (stepRole !== 'DIRECTEUR' || !ctx.directeurId || ctx.directeurId === user.id);
  return {
    canEdit: ['BROUILLON', 'RETOURNE', 'REFUSE'].includes(d.status) && isOwner,
    canSubmit: ['BROUILLON', 'RETOURNE', 'REFUSE'].includes(d.status) && isOwner,
    canDecide,
    stepRole: stepRole ?? null,
    canReopen: user.role === 'ADMIN' && !['BROUILLON', 'RETOURNE', 'PAYE'].includes(d.status),
    canMarkPaid: ctx.type === 'DP' && d.status === 'APPROUVE' && (user.role === 'DAF' || user.role === 'ADMIN'),
    canDelete: d.status === 'BROUILLON' && isOwner && !d.number,
  };
}

export async function validationHistory(type: EntityType, id: number, db: Db) {
  return query<any>(
    `SELECT v.*, u.full_name, u.job_title FROM validations v JOIN users u ON u.id = v.user_id
     WHERE v.entity_type=$1 AND v.entity_id=$2 ORDER BY v.created_at`,
    [type, id],
    db,
  );
}
