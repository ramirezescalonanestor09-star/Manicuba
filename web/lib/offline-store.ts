// Lo que la app guarda en el telefono para funcionar sin senal:
//  - copia de las ultimas respuestas del servidor (agenda, solicitudes, clientas...)
//  - bandeja de salida: cambios hechos sin conexion que esperan a enviarse.
// Solo almacenamiento y eventos; el envio vive en lib/api.ts.

const CACHE_PREFIX = 'manicuba.cache:';
const OUTBOX_KEY = 'manicuba.outbox';
const MAX_ENTRY_CHARS = 400_000;

export const NET_EVENT = 'manicuba:net';
export const OUTBOX_EVENT = 'manicuba:outbox';
export const SYNCED_EVENT = 'manicuba:synced';

const isBrowser = typeof window !== 'undefined';

function emit(name: string) {
  if (isBrowser) window.dispatchEvent(new Event(name));
}

// --- Copia local de lecturas -------------------------------------------------

export function cacheGet<T = unknown>(path: string): { t: number; data: T } | null {
  if (!isBrowser) return null;
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + path);
    return raw ? (JSON.parse(raw) as { t: number; data: T }) : null;
  } catch {
    return null;
  }
}

function cacheKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(CACHE_PREFIX)) keys.push(k);
  }
  return keys;
}

export function cachePut(path: string, data: unknown) {
  if (!isBrowser) return;
  const raw = JSON.stringify({ t: Date.now(), data });
  if (raw.length > MAX_ENTRY_CHARS) return;
  try {
    window.localStorage.setItem(CACHE_PREFIX + path, raw);
  } catch {
    // Almacenamiento lleno: suelta la mitad mas vieja y reintenta una vez.
    try {
      const aged = cacheKeys()
        .map((k) => {
          let t = 0;
          try {
            t = JSON.parse(window.localStorage.getItem(k) || '{}').t || 0;
          } catch {
            /* entrada corrupta: se borra primero */
          }
          return { k, t };
        })
        .sort((a, b) => a.t - b.t);
      aged.slice(0, Math.ceil(aged.length / 2)).forEach(({ k }) => window.localStorage.removeItem(k));
      window.localStorage.setItem(CACHE_PREFIX + path, raw);
    } catch {
      /* sin espacio: seguimos sin copia local */
    }
  }
}

export function clearCache() {
  if (!isBrowser) return;
  cacheKeys().forEach((k) => window.localStorage.removeItem(k));
}

// --- Estado de la conexion ---------------------------------------------------

export interface NetState {
  offline: boolean;
  /** Fecha del dato guardado mas viejo que se esta mostrando, si lo hay. */
  dataAt: number | null;
}

let state: NetState = { offline: false, dataAt: null };

export function netState(): NetState {
  return state;
}

export function noteOffline(dataAt: number | null) {
  const oldest =
    dataAt == null ? state.dataAt : state.dataAt == null ? dataAt : Math.min(state.dataAt, dataAt);
  if (state.offline && oldest === state.dataAt) return;
  state = { offline: true, dataAt: oldest };
  emit(NET_EVENT);
}

export function noteOnline() {
  if (!state.offline) return;
  state = { offline: false, dataAt: null };
  emit(NET_EVENT);
}

// --- Bandeja de salida -------------------------------------------------------

export interface OutboxItem {
  /** Codigo unico: el servidor lo usa para no aplicar dos veces el mismo cambio. */
  key: string;
  path: string;
  method: string;
  json: unknown;
  /** Texto que ve la manicuri: "Pago 2500 CUP · Maria Lopez". */
  label: string;
  /** A que pertenece, p. ej. "appointment:12", para marcarlo en pantalla. */
  ref?: string;
  createdAt: number;
  status: 'pending' | 'failed';
  error?: string;
}

export function outboxList(): OutboxItem[] {
  if (!isBrowser) return [];
  try {
    const raw = window.localStorage.getItem(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as OutboxItem[]) : [];
  } catch {
    return [];
  }
}

function outboxSave(items: OutboxItem[]) {
  window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  emit(OUTBOX_EVENT);
}

export function outboxAdd(item: OutboxItem) {
  outboxSave([...outboxList(), item]);
}

export function outboxRemove(key: string) {
  outboxSave(outboxList().filter((i) => i.key !== key));
}

export function outboxUpdate(key: string, patch: Partial<OutboxItem>) {
  outboxSave(outboxList().map((i) => (i.key === key ? { ...i, ...patch } : i)));
}

export function outboxClear() {
  if (isBrowser) window.localStorage.removeItem(OUTBOX_KEY);
  emit(OUTBOX_EVENT);
}

export function outboxFor(ref: string): OutboxItem[] {
  return outboxList().filter((i) => i.ref === ref);
}

export function emitSynced() {
  emit(SYNCED_EVENT);
}

export function newKey(): string {
  if (isBrowser && typeof window.crypto?.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  const rand = () => Math.random().toString(36).slice(2, 12);
  return `${Date.now().toString(36)}-${rand()}-${rand()}`;
}
