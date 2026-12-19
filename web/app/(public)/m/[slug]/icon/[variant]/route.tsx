import { ImageResponse } from 'next/og';

import { brandTheme, hex } from '@/lib/brand';
import { getPublicTenant } from '@/lib/public-tenant';

export const dynamic = 'force-dynamic';

// variante -> [tamano en px, esquinas redondeadas, margen de seguridad]
const VARIANTS: Record<string, { size: number; rounded: boolean; safe: number }> = {
  '192': { size: 192, rounded: true, safe: 0 },
  '512': { size: 512, rounded: true, safe: 0 },
  // iOS y los iconos "maskable" recortan ellos mismos: fondo completo.
  '180': { size: 180, rounded: false, safe: 0 },
  maskable: { size: 512, rounded: false, safe: 0.12 },
};

/** Icono de la app del salon: su inicial sobre sus colores. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string; variant: string }> },
) {
  const { slug, variant } = await params;
  const v = VARIANTS[variant];
  const tenant = v ? await getPublicTenant(slug) : null;
  if (!v || !tenant) return new Response('Not found', { status: 404 });

  const theme = brandTheme(tenant.brandTheme);
  const initial = (tenant.businessName.trim()[0] || 'M').toUpperCase();
  const fontSize = Math.round(v.size * (0.56 - v.safe));

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: `linear-gradient(135deg, ${hex(theme.primary)}, ${hex(theme.accent)})`,
          borderRadius: v.rounded ? Math.round(v.size * 0.23) : 0,
          color: '#ffffff',
          fontSize,
          fontWeight: 700,
        }}
      >
        {initial}
      </div>
    ),
    {
      width: v.size,
      height: v.size,
      headers: { 'Cache-Control': 'public, max-age=300' },
    },
  );
}
