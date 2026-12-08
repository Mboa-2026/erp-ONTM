import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, query } from '../db';
import { requireRole } from '../middleware/auth';
import { audit, diff } from '../services/audit';
import { badRequest, notFound } from '../errors';
import { ROLES } from '../types';
import { intParam } from './util';

const r = Router();

// Listes de sélection accessibles à tous les utilisateurs connectés
r.get('/directors', async (_req, res) => {
  res.json(await query("SELECT id, full_name, job_title FROM users WHERE role='DIRECTEUR' AND active=TRUE ORDER BY full_name"));
});
r.get('/lookup', async (_req, res) => {
  res.json(await query('SELECT id, full_name, role FROM users WHERE active=TRUE ORDER BY full_name'));
});

r.use(requireRole('ADMIN'));

r.get('/', async (_req, res) => {
  res.json(await query('SELECT id, email, full_name, job_title, phone, role, active, last_login_at, created_at FROM users ORDER BY created_at DESC'));
});

const userSchema = z.object({
  email: z.string().trim().email().max(190),
  full_name: z.string().trim().min(2).max(190),
  job_title: z.string().trim().max(190).nullish(),
  phone: z.string().trim().max(60).nullish(),
  role: z.enum(ROLES as [string, ...string[]]),
  active: z.boolean().default(true),
  password: z.string().min(8).max(100).optional().or(z.literal('')),
});

r.post('/', async (req, res) => {
  const b = userSchema.parse(req.body);
  if (!b.password) throw badRequest('Mot de passe obligatoire (8 caractères minimum).');
  if (await one('SELECT 1 FROM users WHERE lower(email)=lower($1)', [b.email])) throw badRequest('E-mail déjà utilisé.');
  const u = await one<any>(
    `INSERT INTO users (email, password_hash, full_name, job_title, phone, role, active) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [b.email.toLowerCase(), await bcrypt.hash(b.password, 12), b.full_name, b.job_title ?? null, b.phone ?? null, b.role, b.active],
  );
  await audit(req, 'UTILISATEUR_CREATION', 'USER', u.id, { email: b.email, role: b.role });
  res.status(201).json({ id: u.id });
});

r.put('/:id', async (req, res) => {
  const id = intParam(req);
  const b = userSchema.parse(req.body);
  const before = await one<any>('SELECT * FROM users WHERE id=$1', [id]);
  if (!before) throw notFound();
  if (id === req.user!.id && (b.role !== 'ADMIN' || !b.active)) throw badRequest('Vous ne pouvez pas retirer vos propres droits administrateur.');
  const dup = await one('SELECT 1 FROM users WHERE lower(email)=lower($1) AND id<>$2', [b.email, id]);
  if (dup) throw badRequest('E-mail déjà utilisé.');
  await query(
    `UPDATE users SET email=$2, full_name=$3, job_title=$4, phone=$5, role=$6, active=$7, updated_at=NOW() WHERE id=$1`,
    [id, b.email.toLowerCase(), b.full_name, b.job_title ?? null, b.phone ?? null, b.role, b.active],
  );
  if (b.password) await query('UPDATE users SET password_hash=$2 WHERE id=$1', [id, await bcrypt.hash(b.password, 12)]);
  await audit(req, 'UTILISATEUR_MODIFICATION', 'USER', id, {
    ...diff(before, b, ['email', 'full_name', 'job_title', 'role', 'active']),
    ...(b.password ? { mot_de_passe: 'réinitialisé' } : {}),
  });
  res.json({ ok: true });
});

export default r;
