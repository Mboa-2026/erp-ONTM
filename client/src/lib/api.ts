const TOKEN_KEY = 'ontm_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: any) {
    super(message);
  }
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

async function request<T>(method: string, path: string, body?: unknown, isForm = false): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'Serveur injoignable. Vérifiez votre connexion.');
  }
  if (res.status === 401 && token && !path.startsWith('/auth/login')) onUnauthorized?.();
  const ct = res.headers.get('content-type') ?? '';
  const data = ct.includes('application/json') ? await res.json() : null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Erreur ${res.status}`, data?.details);
  return data as T;
}

export const api = {
  get: <T = any>(p: string) => request<T>('GET', p),
  post: <T = any>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  put: <T = any>(p: string, b?: unknown) => request<T>('PUT', p, b),
  del: <T = any>(p: string) => request<T>('DELETE', p),
  upload: <T = any>(p: string, fd: FormData) => request<T>('POST', p, fd, true),
};

/** Récupère un fichier protégé (PDF, pièce jointe) avec le jeton puis l'ouvre ou le télécharge. */
export async function openProtected(path: string, opts: { download?: boolean; filename?: string } = {}) {
  const win = opts.download ? null : window.open('', '_blank');
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) {
    win?.close();
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error ?? 'Impossible d\'ouvrir le document.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  if (opts.download) {
    const a = document.createElement('a');
    a.href = url;
    a.download = opts.filename ?? 'document';
    a.click();
  } else if (win) {
    win.location.href = url;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
