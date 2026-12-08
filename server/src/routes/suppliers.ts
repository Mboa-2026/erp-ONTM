import { Router } from 'express';
import { z } from 'zod';
import { one, query } from '../db';
import { requireRole } from '../middleware/auth';
import { audit, diff } from '../services/audit';
import { notFound } from '../errors';
import { intParam } from './util';

const r = Router();
export const BANK_ROLES = ['ADMIN', 'DAF'];

r.get('/', async (req, res) => {
  const rows = await query<any>(`SELECT * FROM suppliers ${req.query.active === '1' ? 'WHERE active' : ''} ORDER BY raison_sociale`);
  const showBank = BANK_ROLES.includes(req.user!.role);
  res.json(rows.map((s) => (showBank ? s : { ...s, bank_details: undefined })));
});

const schema = z.object({
  raison_sociale: z.string().trim().min(2).max(255),
  contact_name: z.string().trim().max(190).nullish(),
  address: z.string().trim().max(1000).nullish(),
  phone: z.string().trim().max(80).nullish(),
  email: z.string().trim().email().max(190).nullish().or(z.literal('')),
  nif: z.string().trim().max(80).nullish(),
  stat: z.string().trim().max(80).nullish(),
  bank_details: z.string().trim().max(1000).nullish(),
  active: z.boolean().default(true),
});
const manage = requireRole('ADMIN', 'DAF', 'RPM');

r.post('/', manage, async (req, res) => {
  const b = schema.parse(req.body);
  const bank = BANK_ROLES.includes(req.user!.role) ? b.bank_details ?? null : null;
  const row = await one<any>(
    `INSERT INTO suppliers (raison_sociale, contact_name, address, phone, email, nif, stat, bank_details, active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [b.raison_sociale, b.contact_name ?? null, b.address ?? null, b.phone ?? null, b.email || null, b.nif ?? null, b.stat ?? null, bank, b.active],
  );
  await audit(req, 'FOURNISSEUR_CREATION', 'SUPPLIER', row.id, { raison_sociale: b.raison_sociale });
  res.status(201).json(row);
});

r.put('/:id', manage, async (req, res) => {
  const id = intParam(req);
  const b = schema.parse(req.body);
  const before = await one<any>('SELECT * FROM suppliers WHERE id=$1', [id]);
  if (!before) throw notFound();
  const bank = BANK_ROLES.includes(req.user!.role) ? b.bank_details ?? null : before.bank_details;
  await query(
    `UPDATE suppliers SET raison_sociale=$2, contact_name=$3, address=$4, phone=$5, email=$6, nif=$7, stat=$8, bank_details=$9, active=$10 WHERE id=$1`,
    [id, b.raison_sociale, b.contact_name ?? null, b.address ?? null, b.phone ?? null, b.email || null, b.nif ?? null, b.stat ?? null, bank, b.active],
  );
  const changes = diff(before, { ...b, bank_details: bank }, ['raison_sociale', 'contact_name', 'address', 'phone', 'email', 'nif', 'stat', 'active']);
  if (bank !== before.bank_details) (changes as any).bank_details = 'modifiées';
  await audit(req, 'FOURNISSEUR_MODIFICATION', 'SUPPLIER', id, changes);
  res.json({ ok: true });
});

export default r;
