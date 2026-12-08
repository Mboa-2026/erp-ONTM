import { Router } from 'express';
import fs from 'fs';
import { z } from 'zod';
import { one, query } from '../db';
import { assertView, canEdit, loadDoc } from '../services/access';
import { audit } from '../services/audit';
import { safeUnlink, storedPath, upload, verifyMagic } from '../services/uploads';
import { badRequest, forbidden, notFound } from '../errors';
import { entityFromPath, intParam } from './util';

const r = Router();
const CATEGORIES = ['PROFORMA', 'FACTURE', 'CONTRAT', 'BL', 'JUSTIFICATIF', 'AUTRE'] as const;

async function loadAttachment(req: any) {
  const att = await one<any>('SELECT * FROM attachments WHERE id=$1', [intParam(req)]);
  if (!att) throw notFound('Pièce jointe introuvable.');
  const ctx = await loadDoc(att.entity_type, att.entity_id);
  assertView(req.user!, ctx); // contrôle d'accès à chaque téléchargement
  return { att, ctx };
}

r.get('/file/:id', async (req, res) => {
  const { att } = await loadAttachment(req);
  const p = storedPath(att.stored_name);
  if (!fs.existsSync(p)) throw notFound('Fichier absent du stockage.');
  res.setHeader('Content-Type', att.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(att.original_name)}`);
  fs.createReadStream(p).pipe(res);
});

r.delete('/file/:id', async (req, res) => {
  const { att, ctx } = await loadAttachment(req);
  if (!canEdit(req.user!, ctx) && req.user!.role !== 'ADMIN') throw forbidden('Suppression impossible : document non modifiable.');
  await query('DELETE FROM attachments WHERE id=$1', [att.id]);
  safeUnlink(storedPath(att.stored_name));
  await audit(req, 'PIECE_SUPPRESSION', att.entity_type, att.entity_id, { fichier: att.original_name });
  res.json({ ok: true });
});

r.get('/:type/:id', async (req, res) => {
  const type = entityFromPath(String(req.params.type));
  const ctx = await loadDoc(type, intParam(req));
  assertView(req.user!, ctx);
  res.json(
    await query(
      `SELECT a.id, a.category, a.original_name, a.mime_type, a.size_bytes, a.created_at, u.full_name AS uploaded_by_name
       FROM attachments a JOIN users u ON u.id=a.uploaded_by WHERE a.entity_type=$1 AND a.entity_id=$2 ORDER BY a.created_at`,
      [type, ctx.doc.id],
    ),
  );
});

r.post('/:type/:id', upload.single('file'), async (req, res) => {
  const f = req.file;
  try {
    const type = entityFromPath(String(req.params.type));
    const ctx = await loadDoc(type, intParam(req));
    if (!canEdit(req.user!, ctx) && req.user!.role !== 'ADMIN') throw forbidden('Ajout de pièces impossible : document non modifiable ou accès refusé.');
    if (!f) throw badRequest('Aucun fichier reçu.');
    if (!verifyMagic(f.path, f.mimetype)) throw badRequest('Le contenu du fichier ne correspond pas à son type.');
    const category = z.enum(CATEGORIES).catch('AUTRE').parse(req.body.category);
    const original = f.originalname.replace(/[^\p{L}\p{N}._\- ()]/gu, '_').slice(0, 200);
    const row = await one<any>(
      `INSERT INTO attachments (entity_type, entity_id, category, original_name, stored_name, mime_type, size_bytes, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [type, ctx.doc.id, category, original, f.filename, f.mimetype, f.size, req.user!.id],
    );
    await audit(req, 'PIECE_AJOUT', type, ctx.doc.id, { fichier: original, categorie: category });
    res.status(201).json(row);
  } catch (e) {
    if (f) safeUnlink(f.path);
    throw e;
  }
});

export default r;
