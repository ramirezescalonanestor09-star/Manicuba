'use client';

// Lo que el telefono de la clienta recuerda del salon. No hay contrasena:
//  - la llave personal (clientKey) da acceso a todo su historial;
//  - sin ella, el telefono solo recuerda las solicitudes que se hicieron desde el.
// La direccion de cada salon es distinta, asi que estos datos nunca se mezclan.

const KEY = 'manicuba.me.key';
const REQUESTS = 'manicuba.me.requests';

function read(k: string): string | null {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
}
function write(k: string, v: string) {
  try {
    window.localStorage.setItem(k, v);
  } catch {
    /* sin almacenamiento: la clienta tendra que usar su enlace cada vez */
  }
}

export function getClientKey(): string | null {
  return read(KEY);
}

export function saveClientKey(key: string) {
  write(KEY, key);
}

export function getRequestTokens(): string[] {
  try {
    const list = JSON.parse(read(REQUESTS) || '[]');
    return Array.isArray(list) ? list.filter((t) => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberRequest(token: string) {
  const list = getRequestTokens();
  if (!list.includes(token)) write(REQUESTS, JSON.stringify([token, ...list].slice(0, 50)));
}

export function forgetMe() {
  try {
    window.localStorage.removeItem(KEY);
    window.localStorage.removeItem(REQUESTS);
  } catch {
    /* ignore */
  }
}
