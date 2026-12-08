import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth';
import { audit } from '../services/audit';
import { getSettings, setSetting } from '../services/settings';
import { logoPath, safeUnlink, storedPath, upload, verifyMagic } from '../services/uploads';
import { smtpConfigured } from '../services/mailer';
import { DEFAULT_SETTINGS } from '../db/budgetData';
import { badRequest, forbidden } from '../errors';
import { VALIDATOR_ROLES } from '../types';

const r = Router();

const PUBLIC_KEYS = ['org_name', 'org_short', 'registration_enabled'];
// Clés que la DAF peut modifier (taxes, taux, contrôle budgétaire)
const DAF_KEYS = ['taxes', 'exchange_rates', 'budget_control', 'budget_method', 'objectifs', 'bailleurs'];

r.get('/public', async (_req, res) => {
  const s = await getSettings();
  res.json(Object.fromEntries(PUBLIC_KEYS.map((k) => [k, s[k]])));
});

r.get('/logo', async (_req, res) => {
  const s = await getSettings();
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(logoPath(s.logo_file));
});

r.get('/', authenticate, async (_req, res) => {
  res.json({ ...(await getSettings()), smtp_configured: smtpConfigured() });
});

const circuit = z.array(z.enum(VALIDATOR_ROLES as [string, ...string[]])).min(1, 'Le circuit doit comporter au moins une étape');
const schemas: Record<string, z.ZodTypeAny> = {
  org_name: z.string().max(255), org_short: z.string().max(40), org_address: z.string().max(500), org_contact: z.string().max(255),
  de_name: z.string().min(1).max(255), daf_name: z.string().min(1).max(255),
  pdf_primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/), pdf_header_text: z.string().max(255), pdf_footer_text: z.string().max(500),
  default_currency: z.enum(['MGA', 'EUR', 'USD']),
  taxes: z.array(z.object({ label: z.string().min(1).max(80), rate: z.number().min(0).max(100) })).min(1),
  exchange_rates: z.object({ MGA: z.literal(1), EUR: z.number().positive(), USD: z.number().positive() }),
  objectifs: z.array(z.string().min(1).max(120)), bailleurs: z.array(z.string().min(1).max(190)),
  budget_control: z.boolean(), budget_method: z.enum(['ENGAGE', 'PAYE']),
  circuit_memo: circuit, circuit_bc: circuit, circuit_dp: circuit,
  skip_rpm_without_procurement: z.boolean(),
  required_proformas: z.number().int().min(0).max(10),
  dp_required_annexes: z.array(z.enum(['MEMORANDUM', 'BON_COMMANDE', 'FACTURE', 'PROFORMA', 'CONTRAT', 'BL'])),
  registration_enabled: z.boolean(), registration_auto_activate: z.boolean(),
  allow_date_edit_roles: z.array(z.string()),
};

r.put('/', authenticate, requireRole('ADMIN', 'DAF'), async (req, res) => {
  const body = z.record(z.string(), z.unknown()).parse(req.body);
  const changed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (!(k in schemas)) continue;
    if (req.user!.role !== 'ADMIN' && !DAF_KEYS.includes(k)) throw forbidden(`Paramètre réservé à l'administrateur : ${k}`);
    const parsed = schemas[k].safeParse(v);
    if (!parsed.success) throw badRequest(`Valeur invalide pour « ${k} » : ${parsed.error.issues[0]?.message}`);
    await setSetting(k, parsed.data, req.user!.id);
    changed[k] = parsed.data;
  }
  await audit(req, 'PARAMETRES_MODIFICATION', 'SETTINGS', null, changed);
  res.json({ ok: true });
});

r.post('/logo', authenticate, requireRole('ADMIN'), upload.single('file'), async (req, res) => {
  const f = req.file;
  if (!f) throw badRequest('Aucun fichier reçu.');
  if (!['image/png', 'image/jpeg'].includes(f.mimetype) || !verifyMagic(f.path, f.mimetype)) {
    safeUnlink(f.path);
    throw badRequest('Le logo doit être une image PNG ou JPG valide.');
  }
  const s = await getSettings();
  if (s.logo_file) safeUnlink(storedPath(s.logo_file));
  await setSetting('logo_file', f.filename, req.user!.id);
  await audit(req, 'LOGO_MODIFICATION', 'SETTINGS', null, { fichier: f.originalname });
  res.json({ ok: true });
});

r.delete('/logo', authenticate, requireRole('ADMIN'), async (req, res) => {
  const s = await getSettings();
  if (s.logo_file) safeUnlink(storedPath(s.logo_file));
  await setSetting('logo_file', DEFAULT_SETTINGS.logo_file, req.user!.id);
  await audit(req, 'LOGO_REINITIALISATION', 'SETTINGS', null);
  res.json({ ok: true });
});

export default r;
