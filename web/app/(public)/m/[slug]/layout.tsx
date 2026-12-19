import type { Metadata, Viewport } from 'next';

import { BrandStyle } from '@/components/BrandStyle';
import { SalonTabs } from '@/components/SalonTabs';
import { getPublicTenant, salonAppMetadata, salonThemeColor } from '@/lib/public-tenant';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const tenant = await getPublicTenant(slug);
  return tenant ? salonAppMetadata(tenant) : {};
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  const { slug } = await params;
  const tenant = await getPublicTenant(slug);
  return tenant ? { themeColor: salonThemeColor(tenant.brandTheme) } : {};
}

export default async function SalonLayout({
  children,
  params,
}: Props & { children: React.ReactNode }) {
  const { slug } = await params;
  const tenant = await getPublicTenant(slug);
  return (
    <>
      {tenant && <BrandStyle theme={tenant.brandTheme} />}
      {children}
      {tenant && <SalonTabs slug={tenant.slug} />}
    </>
  );
}
