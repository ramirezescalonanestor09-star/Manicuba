// Cada salon vive en su subdominio (salon-demo.manicuba.app) y el servidor decide de que
// salon se trata por ese nombre. Aqui se calcula, para cada caso, a que direccion llamar.

const ENV_API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
const ENV_SITE = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/** Dominio sin el subdominio del salon: lvh.me, manicuba.app, localhost. */
export function baseDomain(hostname: string): string {
  const parts = hostname.split('.');
  if (parts[parts.length - 1] === 'localhost') return 'localhost';
  return parts.slice(-2).join('.');
}

/** Nombre de salon valido como subdominio. Cualquier otra cosa no llega a una direccion. */
export const isSalonSlug = (s: string | null | undefined): s is string =>
  !!s && /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(s);

function origin(envUrl: string, sub: string | null): string {
  // El slug viene de la URL que escribe cualquiera: sin esta comprobacion, "/m/otro.com%23"
  // haria que la web pidiera los datos del salon a un servidor ajeno.
  if (sub && !isSalonSlug(sub)) sub = null;
  const u = new URL(envUrl);
  const host = (sub ? `${sub}.` : '') + baseDomain(u.hostname);
  return `${u.protocol}//${host}${u.port ? `:${u.port}` : ''}`;
}

/** Subdominio de un nombre de host ("salon-demo.lvh.me" -> "salon-demo"), o null. */
export function subdomainOf(hostname: string): string | null {
  const host = hostname.split(':')[0];
  const base = baseDomain(host);
  if (host === base || !host.endsWith(`.${base}`)) return null;
  const sub = host.slice(0, -base.length - 1);
  return sub && sub !== 'www' ? sub : null;
}

/** Subdominio de la pagina abierta en el navegador. */
export function currentSalon(): string | null {
  return typeof window === 'undefined' ? null : subdomainOf(window.location.hostname);
}

/** API de un salon concreto. Sin salon, la API general (registro, inicio de sesion). */
export const apiFor = (slug: string | null): string => origin(ENV_API, slug);
/** Web de un salon concreto. */
export const siteFor = (slug: string | null): string => origin(ENV_SITE, slug);

/** API que corresponde a una ruta: la del salon nombrado en ella o la de la pagina actual. */
export function apiForPath(path: string): string {
  const named = path.match(/^\/?public\/tenants\/([^/?]+)/)?.[1];
  if (named) return apiFor(decodeURIComponent(named));
  // En el servidor (sin navegador) se usa la direccion configurada.
  return typeof window === 'undefined' ? ENV_API : apiFor(currentSalon());
}

/** Direccion web del salon abierto, para armar enlaces que se comparten. */
export function siteUrl(): string {
  return typeof window === 'undefined' ? ENV_SITE : window.location.origin;
}

/**
 * Tras entrar o registrarse: si la manicuri no esta en la direccion de su salon, se la
 * lleva alli. La sesion viaja en el fragmento (#), que no se envia a ningun servidor.
 */
export function salonEntryUrl<T extends { tenant: { slug: string } }>(session: T): string | null {
  if (currentSalon() === session.tenant.slug) return null;
  const payload = btoa(unescape(encodeURIComponent(JSON.stringify(session))));
  return `${siteFor(session.tenant.slug)}/entrar#s=${encodeURIComponent(payload)}`;
}

export function readEntryPayload(hash: string): unknown | null {
  try {
    const raw = new URLSearchParams(hash.replace(/^#/, '')).get('s');
    return raw ? JSON.parse(decodeURIComponent(escape(atob(raw)))) : null;
  } catch {
    return null;
  }
}
