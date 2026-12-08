export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}
export const badRequest = (m: string, d?: unknown) => new HttpError(400, m, d);
export const forbidden = (m = 'Accès refusé : vous ne disposez pas des droits nécessaires.') => new HttpError(403, m);
export const notFound = (m = 'Élément introuvable.') => new HttpError(404, m);
export const conflict = (m: string) => new HttpError(409, m);
