import type { Metadata } from 'next';
import { cache } from 'react';

import { apiFor, isSalonSlug } from './hosts';
import { brandTheme, hex } from './brand';

export interface TenantPublic {
  slug: string;
  businessName: string;
  ownerName: string;
  bio: string | null;
  brandTheme: string;
  defaultCurrency: 'CUP' | 'MLC' | 'USD';
  availableNowUntil: string | null;
  availableNowNote: string | null;
  services: Array<{
    id: string;
    name: string;
    description: string | null;
    durationMin: number;
    priceCUP: number | null;
    priceMLC: number | null;
    priceUSD: number | null;
    coverImage: string | null;
  }>;
  galleryItems: Array<{ id: string; storageKey: string; caption: string | null }>;
  careTips: Array<{ id: number; title: string; body: string }>;
  faqs?: Array<{ q: string; a: string }>;
  cancelHours?: number;
}

// cache(): layout, pagina y metadatos comparten una sola consulta por peticion.
export const getPublicTenant = cache(async (slug: string): Promise<TenantPublic | null> => {
  if (!isSalonSlug(slug)) return null;
  try {
    const res = await fetch(`${apiFor(slug)}/api/public/tenants/${encodeURIComponent(slug)}/`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as TenantPublic;
  } catch {
    return null;
  }
});

/** Metadatos para que la pagina se instale como la app del salon, no como Manicuba. */
export function salonAppMetadata(t: {
  slug: string;
  businessName: string;
  bio?: string | null;
}): Metadata {
  return {
    title: t.businessName,
    description: t.bio || `Agenda tu cita con ${t.businessName}.`,
    manifest: `/m/${t.slug}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: t.businessName, statusBarStyle: 'default' },
    icons: {
      icon: [
        { url: `/m/${t.slug}/icon/192`, sizes: '192x192', type: 'image/png' },
        { url: `/m/${t.slug}/icon/512`, sizes: '512x512', type: 'image/png' },
      ],
      apple: [{ url: `/m/${t.slug}/icon/180`, sizes: '180x180' }],
    },
  };
}

export function salonThemeColor(theme: string | null | undefined): string {
  return hex(brandTheme(theme).primary);
}
