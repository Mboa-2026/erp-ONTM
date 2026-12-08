import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { MulterError } from 'multer';
import { HttpError } from '../errors';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err instanceof ZodError) {
    const issues = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return res.status(400).json({ error: 'Données invalides : ' + issues.map((i) => `${i.field || 'champ'} (${i.message})`).join(', '), details: issues });
  }
  if (err instanceof MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop volumineux.' : 'Téléversement refusé.';
    return res.status(400).json({ error: msg });
  }
  // Erreur technique : journalisée côté serveur, message générique côté utilisateur
  console.error('[ERREUR]', err);
  res.status(500).json({ error: 'Une erreur interne est survenue. Veuillez réessayer ou contacter l\'administrateur.' });
}
