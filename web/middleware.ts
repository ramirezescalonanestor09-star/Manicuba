import { NextResponse, type NextRequest } from 'next/server';

import { baseDomain, isSalonSlug, subdomainOf } from '@/lib/hosts';

/**
 * La app de un salon vive en su subdominio. Si alguien abre /m/<salon> desde el dominio
 * principal (o desde el de otro salon) se le lleva al correcto: alli es donde responde la
 * API de ese salon, y asi las llaves de clienta de distintos salones no comparten origen.
 */
export function middleware(req: NextRequest) {
  const slug = req.nextUrl.pathname.split('/')[2];
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').toLowerCase();
  if (!host || !isSalonSlug(slug) || subdomainOf(host) === slug) return NextResponse.next();

  const [name, port] = host.split(':');
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '');
  const target = `${proto}://${slug}.${baseDomain(name)}${port ? `:${port}` : ''}`;
  return NextResponse.redirect(`${target}${req.nextUrl.pathname}${req.nextUrl.search}`, 307);
}

export const config = { matcher: '/m/:path*' };
