export type Role = 'ADMIN' | 'DEMANDEUR' | 'DIRECTEUR' | 'RPM' | 'DAF' | 'DE';
export const ROLES: Role[] = ['ADMIN', 'DEMANDEUR', 'DIRECTEUR', 'RPM', 'DAF', 'DE'];
export const VALIDATOR_ROLES: Role[] = ['DIRECTEUR', 'RPM', 'DAF', 'DE'];
export type EntityType = 'MEMO' | 'BC' | 'DP';
export type DocStatus = 'BROUILLON' | 'SOUMIS' | 'EN_COURS' | 'RETOURNE' | 'REFUSE' | 'APPROUVE' | 'PAYE';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
