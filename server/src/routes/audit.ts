import { Router } from 'express';
import { query } from '../db';
import { requireRole } from '../middleware/auth';
import { str } from './util';

const r = Router();
r.use(requireRole('ADMIN', 'DAF', 'DE'));

r.get('/', async (req, res) => {
  const params: unknown[] = [];
  const where: string[] = ['TRUE'];
  const add = (cond: string, v: unknown) => { params.push(v); where.push(cond.replace('?', `$${params.length}`)); };
  if (str(req.query.action)) add('l.action ILIKE ?', `%${req.query.action}%`);
  if (str(req.query.entity_type)) add('l.entity_type = ?', req.query.entity_type);
  if (req.query.user_id) add('l.user_id = ?', Number(req.query.user_id));
  if (str(req.query.from)) add('l.created_at >= ?::date', req.query.from);
  if (str(req.query.to)) add("l.created_at < (?::date + INTERVAL '1 day')", req.query.to);
  res.json(
    await query(
      `SELECT l.*, u.full_name FROM audit_logs l LEFT JOIN users u ON u.id = l.user_id WHERE ${where.join(' AND ')}
       ORDER BY l.created_at DESC LIMIT 1000`,
      params,
    ),
  );
});

export default r;
