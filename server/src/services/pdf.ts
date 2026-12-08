import PDFDocument from 'pdfkit';
import { Response } from 'express';
import { getSettings } from './settings';
import { logoPath } from './uploads';
import { decimalsFor } from './calc';

type Doc = PDFKit.PDFDocument;

const MODE_LABELS: Record<string, string> = {
  ESPECES: 'Espèces', CARTE: 'Carte bancaire', CHEQUE: 'Chèque', MVOLA: 'MVola', VIREMENT: 'Virement bancaire', ECHANGE: 'Échange de services',
};
export const ANNEX_LABELS: Record<string, string> = {
  MEMORANDUM: 'Mémorandum', BON_COMMANDE: 'Bon de commande', FACTURE: 'Facture', PROFORMA: 'Proforma', CONTRAT: 'Contrat', BL: 'Bon de livraison (BL) ou rapport',
};
const DECISION_LABELS: Record<string, string> = { VALIDE: 'Validé', REFUSE: 'Refusé', RETOUR: 'Retourné pour correction', REOUVERT: 'Rouvert' };

function money(v: number, currency = 'MGA') {
  const d = decimalsFor(currency);
  const s = Number(v ?? 0).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/ | /g, ' ');
  return `${s} ${currency}`;
}
const fdate = (v: string | Date | null) => (v ? new Date(v).toLocaleDateString('fr-FR') : '—');
const fdatetime = (v: string | Date | null) =>
  v ? new Date(v).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

interface Ctx { doc: Doc; color: string; s: Record<string, any>; left: number; width: number }

function header(c: Ctx, title: string, number: string | null, date: string | null, statusLabel: string) {
  const { doc, color, s, left, width } = c;
  try { doc.image(logoPath(s.logo_file), left, 30, { fit: [120, 52] }); } catch { /* logo absent */ }
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#111').text(s.pdf_header_text || s.org_name, left + 130, 34, { width: width - 130, align: 'right' });
  doc.font('Helvetica').fontSize(8).fillColor('#555').text(`${s.org_address ?? ''}  ·  ${s.org_contact ?? ''}`, left + 130, 50, { width: width - 130, align: 'right' });
  doc.moveTo(left, 90).lineTo(left + width, 90).lineWidth(2).strokeColor(color).stroke();
  doc.rect(left, 100, width, 34).fill(color);
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#fff').text(title.toUpperCase(), left + 12, 110, { width: width / 2 });
  doc.font('Helvetica').fontSize(9).text(`N° ${number ?? 'BROUILLON'}`, left + width / 2, 106, { width: width / 2 - 12, align: 'right' });
  doc.text(`Date : ${fdate(date)}  ·  Statut : ${statusLabel}`, left + width / 2, 119, { width: width / 2 - 12, align: 'right' });
  doc.fillColor('#111');
  doc.y = 148;
}

function ensureSpace(c: Ctx, h: number) {
  if (c.doc.y + h > c.doc.page.height - 70) c.doc.addPage();
}

function section(c: Ctx, title: string) {
  ensureSpace(c, 40);
  const { doc, color, left, width } = c;
  doc.moveDown(0.6);
  const y = doc.y;
  doc.rect(left, y, 3, 13).fill(color);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(color).text(title, left + 9, y + 1, { width });
  doc.fillColor('#111').moveDown(0.3);
}

/** Grille "libellé : valeur" sur 2 colonnes */
function fields(c: Ctx, pairs: [string, string | null | undefined][], cols = 2) {
  const { doc, left, width } = c;
  const colW = width / cols;
  for (let i = 0; i < pairs.length; i += cols) {
    const row = pairs.slice(i, i + cols);
    const heights = row.map(([, v]) => doc.font('Helvetica').fontSize(9).heightOfString(String(v ?? '—'), { width: colW - 10 }) + 12);
    const h = Math.max(...heights);
    ensureSpace(c, h);
    const y = doc.y;
    row.forEach(([k, v], j) => {
      const x = left + j * colW;
      doc.font('Helvetica').fontSize(7.5).fillColor('#6b7280').text(k.toUpperCase(), x, y, { width: colW - 10 });
      doc.font('Helvetica').fontSize(9).fillColor('#111').text(String(v ?? '—') || '—', x, y + 10, { width: colW - 10 });
    });
    doc.y = y + h + 2;
  }
}

function paragraph(c: Ctx, label: string, text: string) {
  const { doc, left, width } = c;
  ensureSpace(c, 30);
  doc.font('Helvetica').fontSize(7.5).fillColor('#6b7280').text(label.toUpperCase(), left, doc.y, { width });
  doc.font('Helvetica').fontSize(9).fillColor('#111').text(text || '—', left, doc.y + 2, { width, align: 'justify' });
  doc.moveDown(0.5);
}

interface Col { label: string; width: number; align?: 'left' | 'right' | 'center' }
function table(c: Ctx, cols: Col[], rows: string[][], totals: [string, string][] = []) {
  const { doc, color, left, width } = c;
  const totalW = cols.reduce((s, x) => s + x.width, 0);
  const scale = width / totalW;
  const ws = cols.map((x) => x.width * scale);
  const drawHead = () => {
    const y = doc.y;
    doc.rect(left, y, width, 18).fill(color);
    let x = left;
    cols.forEach((col, i) => {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#fff').text(col.label, x + 4, y + 5, { width: ws[i] - 8, align: col.align ?? 'left' });
      x += ws[i];
    });
    doc.y = y + 18;
  };
  ensureSpace(c, 40);
  drawHead();
  rows.forEach((row, ri) => {
    const h = Math.max(...row.map((v, i) => doc.font('Helvetica').fontSize(8.5).heightOfString(v, { width: ws[i] - 8 }))) + 8;
    if (doc.y + h > doc.page.height - 70) { doc.addPage(); drawHead(); }
    const y = doc.y;
    if (ri % 2 === 1) doc.rect(left, y, width, h).fill('#f3f4f6');
    let x = left;
    row.forEach((v, i) => {
      doc.font('Helvetica').fontSize(8.5).fillColor('#111').text(v, x + 4, y + 4, { width: ws[i] - 8, align: cols[i].align ?? 'left' });
      x += ws[i];
    });
    doc.y = y + h;
  });
  if (!rows.length) {
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#6b7280').text('Aucune ligne.', left + 4, doc.y + 4);
    doc.moveDown(0.5);
  }
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.5).strokeColor('#d1d5db').stroke();
  for (const [k, v] of totals) {
    ensureSpace(c, 16);
    const y = doc.y + 3;
    const bold = /total|reste|solde/i.test(k);
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#111')
      .text(k, left + width * 0.45, y, { width: width * 0.3, align: 'right' })
      .text(v, left + width * 0.75, y, { width: width * 0.25 - 4, align: 'right' });
    doc.y = y + 13;
  }
  doc.moveDown(0.4);
}

function checkboxes(c: Ctx, all: Record<string, string>, checked: string[]) {
  const { doc, left, width } = c;
  ensureSpace(c, 40);
  const entries = Object.entries(all);
  const colW = width / 3;
  entries.forEach(([k, label], i) => {
    const x = left + (i % 3) * colW;
    if (i % 3 === 0 && i > 0) doc.y += 15;
    const y = doc.y;
    doc.rect(x, y, 9, 9).lineWidth(0.8).strokeColor('#374151').stroke();
    if (checked.includes(k)) doc.font('Helvetica-Bold').fontSize(9).fillColor('#111').text('X', x + 1.5, y + 0.5);
    doc.font('Helvetica').fontSize(8.5).fillColor('#111').text(label, x + 14, y, { width: colW - 16 });
    doc.y = y;
  });
  doc.y += 18;
}

function attachmentsList(c: Ctx, atts: any[]) {
  if (!atts.length) return paragraph(c, 'Pièces justificatives', 'Aucune pièce jointe.');
  table(c, [{ label: 'Catégorie', width: 90 }, { label: 'Fichier', width: 280 }, { label: 'Ajouté le', width: 90 }],
    atts.map((a) => [a.category, a.original_name, fdate(a.created_at)]));
}

function validationsBlock(c: Ctx, circuit: any[], history: any[]) {
  section(c, 'Historique des validations');
  const rows = history.map((h) => [
    fdatetime(h.created_at), h.role, h.full_name, DECISION_LABELS[h.decision] ?? h.decision, (h.derogation ? '[Dérogation] ' : '') + (h.observation ?? ''),
  ]);
  table(c, [{ label: 'Date / heure', width: 80 }, { label: 'Rôle', width: 70 }, { label: 'Intervenant', width: 100 }, { label: 'Décision', width: 70 }, { label: 'Observations', width: 180 }], rows);
  // Cases de visa
  section(c, 'Visas et signatures');
  const { doc, left, width } = c;
  const steps = [{ role_label: 'Demandeur / Préparateur', user: null, date: null, state: 'SIGNE' }, ...circuit];
  const n = Math.min(steps.length, 5);
  const w = width / n;
  ensureSpace(c, 85);
  const y = doc.y;
  steps.slice(0, n).forEach((st: any, i) => {
    const x = left + i * w;
    doc.rect(x + 2, y, w - 4, 78).lineWidth(0.6).strokeColor('#9ca3af').stroke();
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#111').text(st.role_label, x + 6, y + 5, { width: w - 12, align: 'center' });
    if (st.user) {
      doc.font('Helvetica').fontSize(7.5).fillColor('#111').text(st.user, x + 6, y + 30, { width: w - 12, align: 'center' });
      doc.fillColor(st.state === 'VALIDE' ? '#047857' : '#b91c1c').text(`${DECISION_LABELS[st.state] ?? st.state} – ${fdatetime(st.date)}`, x + 6, y + 44, { width: w - 12, align: 'center' });
    }
  });
  doc.y = y + 86;
}

function footer(c: Ctx) {
  const { doc, s, left, width } = c;
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - 45;
    doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.5).strokeColor('#d1d5db').stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor('#6b7280')
      .text(s.pdf_footer_text ?? '', left, y + 6, { width: width - 80, lineBreak: false, height: 10 })
      .text(`Page ${i + 1} / ${range.count}`, left + width - 80, y + 6, { width: 80, align: 'right', lineBreak: false, height: 10 });
  }
}

export async function renderPdf(res: Response, detail: any, download: boolean) {
  const s = await getSettings();
  const doc = new PDFDocument({ size: 'A4', margins: { top: 40, bottom: 20, left: 42, right: 42 }, bufferPages: true, info: { Title: detail.doc.number ?? 'Document ONTM', Author: s.org_short } });
  const c: Ctx = { doc, color: s.pdf_primary_color || '#0f6b4f', s, left: 42, width: doc.page.width - 84 };
  const d = detail.doc;
  const filename = `${d.number ?? detail.type + '-brouillon-' + d.id}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${filename}"`);
  doc.pipe(res);

  const budget = detail.budget
    ? String(detail.budget.label).startsWith(String(detail.budget.code).replace(/\.$/, '')) ? detail.budget.label : `${detail.budget.code} – ${detail.budget.label}`
    : '—';
  const pct = (v: number) => `${v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;

  if (detail.type === 'MEMO') {
    header(c, 'Mémorandum', d.number, d.memo_date, detail.status_label);
    section(c, 'Informations générales');
    fields(c, [
      ['Demandeur', detail.requester?.full_name], ['À', d.to_label],
      ['Directeur de rattachement', detail.directeur?.full_name], ['Date', fdate(d.memo_date)],
      ['Volet budgétaire', detail.budget?.category], ['Code budgétaire', budget],
    ]);
    fields(c, [['Objet', d.objet]], 1);
    section(c, "Description de l'activité et impacts attendus");
    paragraph(c, "Description de l'activité", d.description);
    paragraph(c, 'Pertinence et impacts attendus', d.impacts);
    section(c, d.has_procurement ? 'Passation de marchés – articles' : 'Liste des bénéficiaires');
    if (d.has_procurement) {
      table(c, [{ label: 'Désignation', width: 250 }, { label: 'Qté', width: 50, align: 'right' }, { label: 'Prix unitaire', width: 90, align: 'right' }, { label: 'Montant total', width: 100, align: 'right' }],
        d.items.map((i: any) => [i.designation, String(i.quantity), money(i.unit_price), money(i.total)]), [['Montant total de la commande', money(d.total_amount)]]);
    } else {
      table(c, [{ label: 'Bénéficiaire', width: 200 }, { label: 'Montant attribué', width: 110, align: 'right' }, { label: 'Observation', width: 180 }],
        d.beneficiaries.map((b: any) => [b.name, money(b.amount), b.observation ?? '']), [['Total bénéficiaires', money(d.total_amount)]]);
    }
    section(c, 'Pièces justificatives');
    attachmentsList(c, detail.attachments);
  }

  if (detail.type === 'BC') {
    const cur = d.currency;
    header(c, 'Bon de commande', d.number, d.po_date, detail.status_label);
    section(c, 'Informations générales');
    fields(c, [
      ['Préparateur', detail.preparer?.full_name], ['Directeur de rattachement', detail.directeur?.full_name],
      ['Mémorandum d\'origine', detail.memo.number], ['Date', fdate(d.po_date)],
      ['N° proforma', d.proforma_number], ['Devise', cur],
      ['Objectif', d.objectif], ['Bailleur', d.bailleur],
      ['Taxe applicable', d.tax_label ? `${d.tax_label} (${d.tax_rate} %)` : `${d.tax_rate} %`], ['BC remplacé', detail.replaced?.number],
      ['Code budgétaire', budget], ['Volet', detail.budget?.category],
    ]);
    fields(c, [['Objet', d.objet]], 1);
    section(c, 'Fournisseur / prestataire');
    const sp = detail.supplier ?? {};
    fields(c, [['Raison sociale', sp.raison_sociale], ['Contact', sp.contact_name], ['Adresse', sp.address], ['Téléphone', sp.phone], ['E-mail', sp.email], ['NIF / STAT', [sp.nif, sp.stat].filter(Boolean).join(' / ')]]);
    section(c, 'Articles');
    table(c,
      [{ label: 'Désignation', width: 170 }, { label: 'Qté', width: 35, align: 'right' }, { label: 'PU', width: 70, align: 'right' }, { label: 'Rem. %', width: 40, align: 'right' }, { label: 'Brut', width: 75, align: 'right' }, { label: 'Remise', width: 65, align: 'right' }, { label: 'Net', width: 80, align: 'right' }],
      d.items.map((i: any) => [i.designation, String(i.quantity), money(i.unit_price, cur), String(i.discount_pct), money(i.gross, cur), money(i.discount, cur), money(i.net, cur)]),
      [['Sous-total (net)', money(d.subtotal, cur)], ['Remises totales', money(d.discount_total, cur)], [`Taxes (${d.tax_rate} %)`, money(d.tax_amount, cur)], ['Autres frais', money(d.other_fees, cur)], ['Total TTC', money(d.total_ttc, cur)], ['Acompte', money(d.acompte, cur)], ['Solde restant à payer', money(d.solde, cur)]],
    );
    if (d.observations) paragraph(c, 'Observations', d.observations);
    section(c, 'Pièces justificatives');
    attachmentsList(c, [...detail.memo_attachments, ...detail.attachments]);
  }

  if (detail.type === 'DP') {
    header(c, 'Demande de paiement', d.number, d.dp_date, detail.status_label);
    section(c, 'Informations générales');
    fields(c, [
      ['De', detail.requester?.full_name], ['À', d.to_label],
      ['Copie', d.copy_label], ['Date', fdate(d.dp_date)],
      ['N° mémorandum', detail.memo.number], ['N° bon de commande', detail.po?.number ?? 'Sans BC (bénéficiaires)'],
      ['Volet budgétaire', detail.budget?.category], ['Code budgétaire', budget],
      ['Prestataire', detail.supplier?.raison_sociale ?? d.ordre_de], ['Montant de la prestation', money(d.montant_total)],
    ]);
    fields(c, [['Objet', d.objet]], 1);
    if (d.currency_source !== 'MGA') paragraph(c, 'Conversion', `BC en ${d.currency_source} – taux appliqué : 1 ${d.currency_source} = ${d.exchange_rate} MGA`);
    section(c, 'Documents annexes');
    checkboxes(c, ANNEX_LABELS, d.annexes ?? []);
    section(c, 'Paiements');
    const p = detail.payment;
    table(c, [{ label: 'Libellé', width: 250 }, { label: 'Montant (MGA)', width: 130, align: 'right' }, { label: '%', width: 80, align: 'right' }], [
      ['Montant total de la prestation', money(p.montant_total), pct(p.pct_total)],
      ['Acompte déjà payé', money(p.acompte_paye), pct(p.pct_acompte)],
      ['Reste à payer', money(p.reste_a_payer), pct(p.pct_reste)],
    ]);
    if (d.derogation_amount || d.derogation_budget)
      paragraph(c, 'Dérogation', `${d.derogation_amount ? 'Dépassement du montant autorisé' : ''}${d.derogation_amount && d.derogation_budget ? ' + ' : ''}${d.derogation_budget ? 'Budget insuffisant' : ''} – accordée par ${detail.derogation_user?.full_name ?? '—'} : ${d.derogation_reason ?? ''}`);
    section(c, 'Mode de paiement');
    checkboxes(c, MODE_LABELS, d.payment_modes ?? []);
    fields(c, [['À l\'ordre de', d.ordre_de], ['Référence du paiement', d.payment_reference]]);
    if (d.observation) paragraph(c, 'Observation', d.observation);
    section(c, 'Pièces justificatives');
    attachmentsList(c, [...detail.memo_attachments, ...detail.attachments]);
  }

  validationsBlock(c, detail.circuit, detail.validations);
  footer(c);
  doc.end();
}
