import { brandTheme, hex } from '@/lib/brand';
import { getPublicTenant } from '@/lib/public-tenant';

export const dynamic = 'force-dynamic';

/** Manifest de la app de la clienta: nombre, icono y colores del salon. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tenant = await getPublicTenant(slug);
  if (!tenant) return new Response('Not found', { status: 404 });

  const theme = brandTheme(tenant.brandTheme);
  const name = tenant.businessName;
  const shortName = name.length <= 12 ? name : name.split(/\s+/)[0].slice(0, 12);
  const base = `/m/${tenant.slug}`;

  return Response.json(
    {
      name,
      short_name: shortName,
      description: tenant.bio || `Agenda tu cita con ${name}.`,
      // Distinto del panel de la manicuri (id "/"): son dos apps en la misma direccion.
      id: base,
      start_url: `${base}?app=1`,
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#ffffff',
      theme_color: hex(theme.primary),
      lang: 'es-CU',
      icons: [
        { src: `${base}/icon/192`, sizes: '192x192', type: 'image/png' },
        { src: `${base}/icon/512`, sizes: '512x512', type: 'image/png' },
        { src: `${base}/icon/maskable`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      shortcuts: [
        {
          name: 'Agendar cita',
          short_name: 'Agendar',
          url: `${base}/agendar`,
          icons: [{ src: `${base}/icon/192`, sizes: '192x192', type: 'image/png' }],
        },
      ],
    },
    {
      headers: {
        'Content-Type': 'application/manifest+json',
        'Cache-Control': 'public, max-age=300',
      },
    },
  );
}
