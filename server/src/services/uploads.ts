import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { config } from '../config';
import { badRequest } from '../errors';

export const ALLOWED: Record<string, string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

fs.mkdirSync(config.uploadDir, { recursive: true });

export const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.uploadDir),
    filename: (_req, file, cb) => cb(null, crypto.randomBytes(20).toString('hex') + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: config.uploadMaxBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const exts = ALLOWED[file.mimetype];
    if (!exts || !exts.includes(ext)) return cb(badRequest('Type de fichier non autorisé (PDF, JPG, JPEG, PNG uniquement).'));
    cb(null, true);
  },
});

/** Vérifie la signature binaire réelle du fichier (le type MIME déclaré peut être falsifié). */
export function verifyMagic(filePath: string, mime: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(8);
  fs.readSync(fd, buf, 0, 8, 0);
  fs.closeSync(fd);
  if (mime === 'application/pdf') return buf.subarray(0, 4).toString() === '%PDF';
  if (mime === 'image/png') return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  return false;
}

export function safeUnlink(filePath: string) {
  try { fs.unlinkSync(filePath); } catch { /* ignore */ }
}

/** Chemin absolu sûr d'un fichier stocké (empêche toute sortie du dossier). */
export function storedPath(storedName: string) {
  const p = path.resolve(config.uploadDir, path.basename(storedName));
  if (!p.startsWith(config.uploadDir)) throw badRequest('Chemin invalide.');
  return p;
}

export function logoPath(logoFile: string | null | undefined): string {
  if (logoFile) {
    const p = storedPath(logoFile);
    if (fs.existsSync(p)) return p;
  }
  return path.join(config.assetsDir, 'logo.png');
}
