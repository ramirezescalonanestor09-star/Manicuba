import {
  cacheGet,
  cachePut,
  clearCache,
  emitSynced,
  newKey,
  noteOffline,
  noteOnline,
  outboxAdd,
  outboxList,
  outboxRemove,
  outboxUpdate,
} from './offline-store';

import { apiFor, apiForPath, currentSalon } from './hosts';

interface ApiOptions extends RequestInit {
  auth?: boolean;
  json?: unknown;
  _retry?: boolean;
  _replay?: boolean;
}

interface QueueOptions extends ApiOptions {
  /** Texto que vera la manicuri en "pendientes de enviar". */
  label: string;
  /** A que pertenece el cambio, p. ej. "appointment:12". */
  ref?: string;
  /** Cuerpo alternativo para el reenvio (p. ej. un pago con ifUnpaid). */
  offlineJson?: unknown;
}

export type Queued<T> = { queued: false; data: T } | { queued: true };

const ACCESS = 'manicuba.accessToken';
const REFRESH = 'manicuba.refreshToken';

function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACCESS);
}

function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(REFRESH);
}

/** El ultimo intento de renovar la sesion fue rechazado por el servidor (no un fallo de red). */
let refreshRejected = false;
let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshing) return refreshing;
  const token = getRefreshToken();
  if (!token) return null;
  refreshing = (async () => {
    try {
      // SimpleJWT espera {refresh}; devuelve {access, refresh?} (refresh si rotacion=ON).
      const res = await fetch(`${apiFor(currentSalon())}/api/auth/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: token }),
      });
      // Solo un rechazo explicito significa sesion vencida; un 5xx o un corte de red, no.
      refreshRejected = res.status === 400 || res.status === 401;
      if (!res.ok) return null;
      const data = (await res.json()) as { access: string; refresh?: string };
      window.localStorage.setItem(ACCESS, data.access);
      if (data.refresh) window.localStorage.setItem(REFRESH, data.refresh);
      return data.access;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

function extractMessage(text: string, status: number): string {
  try {
    const parsed = JSON.parse(text);
    // Formato de Django/DRF: {detail, code, errors?: {campo: [mensajes]}}.
    if (parsed.errors && typeof parsed.errors === 'object') {
      const first = Object.values(parsed.errors as Record<string, unknown>)[0];
      const msg = Array.isArray(first) ? first[0] : first;
      if (typeof msg === 'string') return msg;
    }
    if (typeof parsed.detail === 'string') return parsed.detail;
    if (typeof parsed.message === 'string') return parsed.message;
    if (parsed.message?.message) return parsed.message.message;
    if (Array.isArray(parsed.message)) return parsed.message.join(', ');
  } catch {
    /* not JSON */
  }
  return `Error ${status}`;
}

/** Django+DRF requiere trailing slash. Normalizamos aqui para evitar 301 que
 * pierden el Authorization en el redirect. Querystring respetado. */
function withSlash(path: string): string {
  const [base, qs] = path.split('?', 2);
  if (!base.endsWith('/')) {
    return `${base}/${qs ? '?' + qs : ''}`;
  }
  return path;
}

async function rawFetch<T>(path: string, opts: ApiOptions): Promise<T> {
  const headers = new Headers(opts.headers);
  if (opts.auth !== false) {
    const token = getAccessToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  if (opts.json !== undefined) headers.set('Content-Type', 'application/json');

  const isBrowser = typeof window !== 'undefined';
  const method = (opts.method || 'GET').toUpperCase();
  // Las lecturas del panel se guardan en el telefono para poder verlas sin senal.
  const keepCopy = isBrowser && method === 'GET' && opts.auth !== false;

  let res: Response;
  try {
    res = await fetch(`${apiForPath(path)}/api${withSlash(path)}`, {
      ...opts,
      headers,
      body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body,
      cache: 'no-store',
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    if (keepCopy) {
      const saved = cacheGet<T>(path);
      noteOffline(saved ? saved.t : null);
      if (saved) return saved.data;
    } else if (isBrowser) {
      noteOffline(null);
    }
    throw new ApiError(0, 'Sin conexion. Revisa la senal e intenta de nuevo.');
  }
  if (isBrowser) {
    noteOnline();
    if (!opts._replay && outboxList().some((i) => i.status === 'pending')) {
      void flushOutbox();
    }
  }

  if (res.status === 401 && opts.auth !== false && !opts._retry) {
    const fresh = await refreshAccessToken();
    if (fresh) return rawFetch<T>(path, { ...opts, _retry: true });
    if (!refreshRejected) throw new ApiError(0, 'Sin conexion. Intentalo de nuevo en un momento.');
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(ACCESS);
      window.localStorage.removeItem(REFRESH);
      window.localStorage.removeItem('manicuba.tenant');
      window.localStorage.removeItem('manicuba.user');
      clearCache();
      const isPublic =
        window.location.pathname === '/' ||
        window.location.pathname.startsWith('/m/') ||
        window.location.pathname.startsWith('/r/') ||
        window.location.pathname.startsWith('/login') ||
        window.location.pathname.startsWith('/registro') ||
        window.location.pathname.startsWith('/olvide-password') ||
        window.location.pathname.startsWith('/reset-password');
      if (!isPublic) window.location.href = '/login';
    }
  }

  if (!res.ok) {
    const text = await res.text();
    throw new ApiError(res.status, extractMessage(text, res.status), text);
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json()) as T;
  if (keepCopy) cachePut(path, data);
  return data;
}

export async function api<T = unknown>(path: string, opts: ApiOptions = {}): Promise<T> {
  return rawFetch<T>(path, opts);
}

export async function publicApi<T = unknown>(
  path: string,
  opts: ApiOptions = {},
): Promise<T> {
  return rawFetch<T>(path, { ...opts, auth: false });
}

/**
 * Cambio que no debe perderse si no hay senal: se intenta enviar y, si la red
 * falla, queda guardado en el telefono y se envia solo cuando vuelve. Lleva un
 * codigo unico para que el servidor nunca lo aplique dos veces.
 */
export async function apiQueued<T = unknown>(path: string, opts: QueueOptions): Promise<Queued<T>> {
  const { label, ref, offlineJson, ...rest } = opts;
  const key = newKey();
  const headers = new Headers(rest.headers);
  headers.set('Idempotency-Key', key);
  try {
    const data = await rawFetch<T>(path, { ...rest, headers });
    return { queued: false, data };
  } catch (err) {
    if (err instanceof ApiError && err.status === 0) {
      outboxAdd({
        key,
        path,
        method: (rest.method || 'POST').toUpperCase(),
        json: offlineJson ?? rest.json,
        label,
        ref,
        createdAt: Date.now(),
        status: 'pending',
      });
      return { queued: true };
    }
    throw err;
  }
}

let flushing: Promise<number> | null = null;

/** Envia en orden lo pendiente. Devuelve cuantos cambios llegaron al servidor. */
export function flushOutbox(): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    try {
      for (const item of outboxList()) {
        if (item.status !== 'pending') continue;
        try {
          await rawFetch(item.path, {
            method: item.method,
            json: item.json,
            headers: { 'Idempotency-Key': item.key },
            _replay: true,
          });
          outboxRemove(item.key);
          sent += 1;
        } catch (err) {
          const status = err instanceof ApiError ? err.status : 0;
          // Sin red, sesion vencida o servidor caido: se reintenta mas tarde.
          if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) break;
          // El servidor lo rechazo (p. ej. la cita ya tenia pago): que lo revise ella.
          outboxUpdate(item.key, {
            status: 'failed',
            error: err instanceof Error ? err.message : 'No se pudo enviar',
          });
        }
      }
    } finally {
      flushing = null;
    }
    if (sent > 0) emitSynced();
    return sent;
  })();
  return flushing;
}
