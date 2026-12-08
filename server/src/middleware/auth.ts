import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { one } from '../db';
import { AuthUser, Role } from '../types';
import { HttpError, forbidden } from '../errors';

export function signToken(user: AuthUser): string {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

/** Vérifie le jeton Bearer ET relit l'utilisateur en base (rôle/statut toujours à jour). */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) return next(new HttpError(401, 'Authentification requise.'));
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
  } catch {
    return next(new HttpError(401, 'Session expirée, veuillez vous reconnecter.'));
  }
  const user = await one<AuthUser & { active: boolean }>(
    'SELECT id, email, full_name, role, active FROM users WHERE id = $1',
    [Number(payload.sub)],
  );
  if (!user || !user.active) return next(new HttpError(401, 'Compte inactif ou supprimé.'));
  req.user = { id: user.id, email: user.email, full_name: user.full_name, role: user.role };
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}
