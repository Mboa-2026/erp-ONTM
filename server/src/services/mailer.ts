import nodemailer, { Transporter } from 'nodemailer';
import { config } from '../config';
import { Db, pool, query } from '../db';
import { getSettings } from './settings';

let transporter: Transporter | null = null;
function getTransporter(): Transporter | null {
  if (!config.smtp.host) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.password } : undefined,
    });
  }
  return transporter;
}

export const smtpConfigured = () => Boolean(config.smtp.host);

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface NotifyInput {
  userIds: number[];
  subject: string;
  /** Lignes "Libellé : valeur" affichées dans l'e-mail */
  lines: [string, string][];
  message?: string;
  link: string; // chemin relatif dans l'application, ex. /memos/12
  entityType: string;
  entityId: number;
}

/**
 * Crée une notification in-app pour chaque destinataire et envoie l'e-mail.
 * L'envoi est fait après la transaction (fire-and-forget) et son statut est journalisé.
 */
export async function notify(input: NotifyInput, db: Db = pool): Promise<number[]> {
  const ids: number[] = [];
  const uniq = [...new Set(input.userIds)].filter(Boolean);
  if (!uniq.length) return ids;
  const users = await query<{ id: number; email: string; full_name: string }>(
    'SELECT id, email, full_name FROM users WHERE id = ANY($1) AND active = TRUE',
    [uniq],
    db,
  );
  const text = [input.message ?? '', ...input.lines.map(([k, v]) => `${k} : ${v}`)].filter(Boolean).join('\n');
  for (const u of users) {
    const row = await query<{ id: number }>(
      `INSERT INTO notifications (user_id, to_email, subject, body, link, entity_type, entity_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [u.id, u.email, input.subject, text, input.link, input.entityType, input.entityId],
      db,
    );
    ids.push(row[0].id);
  }
  return ids;
}

/** Envoie réellement les e-mails des notifications indiquées (appelé après COMMIT). */
export async function dispatchEmails(notificationIds: number[]) {
  if (!notificationIds.length) return;
  const settings = await getSettings();
  const rows = await query<any>(
    `SELECT n.*, u.full_name FROM notifications n LEFT JOIN users u ON u.id = n.user_id WHERE n.id = ANY($1)`,
    [notificationIds],
  );
  const t = getTransporter();
  for (const n of rows) {
    const url = `${config.appUrl}${n.link ?? ''}`;
    const color = settings.pdf_primary_color || '#0f6b4f';
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden">
        <div style="background:${color};color:#fff;padding:16px 20px;font-size:18px;font-weight:bold">${escapeHtml(settings.org_short || 'ONTM')} – ERP Workflow</div>
        <div style="padding:20px;color:#111827">
          <p>Bonjour ${escapeHtml(n.full_name ?? '')},</p>
          <pre style="font-family:Arial,sans-serif;white-space:pre-wrap;background:#f9fafb;padding:12px;border-radius:8px">${escapeHtml(n.body)}</pre>
          <p><a href="${url}" style="display:inline-block;background:${color};color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Ouvrir la demande</a></p>
          <p style="font-size:12px;color:#6b7280">Lien : ${escapeHtml(url)}</p>
        </div>
      </div>`;
    if (!t) {
      await query(`UPDATE notifications SET email_status='SIMULE', sent_at=NOW(), email_error=$2 WHERE id=$1`, [
        n.id,
        'SMTP non configuré : e-mail journalisé sans envoi réel.',
      ]);
      continue;
    }
    try {
      await t.sendMail({ from: config.smtp.from, to: n.to_email, subject: n.subject, text: `${n.body}\n\n${url}`, html });
      await query(`UPDATE notifications SET email_status='ENVOYE', sent_at=NOW(), email_error=NULL WHERE id=$1`, [n.id]);
    } catch (e: any) {
      console.error('[MAIL] Échec envoi', n.to_email, e?.message);
      await query(`UPDATE notifications SET email_status='ECHEC', email_error=$2 WHERE id=$1`, [n.id, String(e?.message ?? e).slice(0, 1000)]);
    }
  }
}
