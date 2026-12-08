import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { one, query } from '../db';
import { authenticate, signToken } from '../middleware/auth';
import { audit } from '../services/audit';
import { getSettings } from '../services/settings';
import { HttpError, badRequest, forbidden } from '../errors';

const r = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Trop de tentatives, réessayez dans quelques minutes.' } });

const password = z.string().min(8, '8 caractères minimum').max(100);

r.post('/login', limiter, async (req, res) => {
  const body = z.object({ email: z.string().email().max(190), password: z.string().min(1).max(100) }).parse(req.body);
  const user = await one<any>('SELECT * FROM users WHERE lower(email)=lower($1)', [body.email.trim()]);
  const ok = user ? await bcrypt.compare(body.password, user.password_hash) : false;
  if (!user || !ok) {
    await audit(req, 'CONNEXION_ECHEC', 'USER', user?.id ?? null, { email: body.email });
    throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
  }
  if (!user.active) throw new HttpError(403, "Votre compte n'est pas encore activé par l'administrateur.");
  await query('UPDATE users SET last_login_at=NOW() WHERE id=$1', [user.id]);
  req.user = { id: user.id, email: user.email, full_name: user.full_name, role: user.role };
  await audit(req, 'CONNEXION', 'USER', user.id);
  res.json({ token: signToken(req.user), user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role, job_title: user.job_title } });
});

r.post('/register', limiter, async (req, res) => {
  const s = await getSettings();
  if (!s.registration_enabled) throw forbidden('Les inscriptions sont désactivées. Contactez l\'administrateur.');
  const body = z
    .object({
      full_name: z.string().trim().min(2).max(190),
      email: z.string().trim().email().max(190),
      password,
      job_title: z.string().trim().max(190).optional(),
      phone: z.string().trim().max(60).optional(),
    })
    .parse(req.body);
  const exists = await one('SELECT 1 FROM users WHERE lower(email)=lower($1)', [body.email]);
  if (exists) throw badRequest('Un compte existe déjà avec cet e-mail.');
  const hash = await bcrypt.hash(body.password, 12);
  const active = Boolean(s.registration_auto_activate);
  const user = await one<any>(
    `INSERT INTO users (email, password_hash, full_name, job_title, phone, role, active) VALUES ($1,$2,$3,$4,$5,'DEMANDEUR',$6)
     RETURNING id, email, full_name, role, job_title`,
    [body.email.toLowerCase(), hash, body.full_name, body.job_title ?? null, body.phone ?? null, active],
  );
  req.user = user;
  await audit(req, 'INSCRIPTION', 'USER', user.id, { email: user.email, active });
  if (!active) return res.status(201).json({ pending: true, message: 'Compte créé. Il sera activé par l\'administrateur.' });
  res.status(201).json({ token: signToken(user), user });
});

r.get('/me', authenticate, async (req, res) => {
  const u = await one('SELECT id, email, full_name, role, job_title, phone FROM users WHERE id=$1', [req.user!.id]);
  res.json(u);
});

r.post('/change-password', authenticate, async (req, res) => {
  const body = z.object({ current: z.string().min(1), next: password }).parse(req.body);
  const u = await one<any>('SELECT password_hash FROM users WHERE id=$1', [req.user!.id]);
  if (!(await bcrypt.compare(body.current, u.password_hash))) throw badRequest('Mot de passe actuel incorrect.');
  await query('UPDATE users SET password_hash=$2, updated_at=NOW() WHERE id=$1', [req.user!.id, await bcrypt.hash(body.next, 12)]);
  await audit(req, 'CHANGEMENT_MDP', 'USER', req.user!.id);
  res.json({ ok: true });
});

export default r;
