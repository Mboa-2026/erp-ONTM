import { Router } from 'express';
import { query } from '../db';
import { requireRole } from '../middleware/auth';
import { dispatchEmails } from '../services/mailer';
import { audit } from '../services/audit';
import { intParam } from './util';

const r = Router();

r.get('/mine', async (req, res) => {
  const rows = await query(
    'SELECT id, subject, body, link, is_read, created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50',
    [req.user!.id],
  );
  const unread = await query<{ n: number }>('SELECT COUNT(*)::int AS n FROM notifications WHERE user_id=$1 AND NOT is_read', [req.user!.id]);
  res.json({ items: rows, unread: unread[0].n });
});

r.post('/read-all', async (req, res) => {
  await query('UPDATE notifications SET is_read=TRUE WHERE user_id=$1', [req.user!.id]);
  res.json({ ok: true });
});

r.post('/:id/read', async (req, res) => {
  await query('UPDATE notifications SET is_read=TRUE WHERE id=$1 AND user_id=$2', [intParam(req), req.user!.id]);
  res.json({ ok: true });
});

// Journal des e-mails (administration)
r.get('/log', requireRole('ADMIN'), async (_req, res) => {
  res.json(
    await query(
      `SELECT n.id, n.to_email, n.subject, n.email_status, n.email_error, n.sent_at, n.created_at, n.entity_type, n.entity_id, u.full_name
       FROM notifications n LEFT JOIN users u ON u.id=n.user_id ORDER BY n.created_at DESC LIMIT 500`,
    ),
  );
});

r.post('/:id/resend', requireRole('ADMIN'), async (req, res) => {
  const id = intParam(req);
  await dispatchEmails([id]);
  await audit(req, 'EMAIL_RENVOI', 'NOTIFICATION', id);
  res.json({ ok: true });
});

export default r;
