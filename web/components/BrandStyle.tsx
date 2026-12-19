import { brandCss } from '@/lib/brand';

/** Pinta la pagina con los colores del salon. */
export function BrandStyle({ theme }: { theme: string | null | undefined }) {
  return <style dangerouslySetInnerHTML={{ __html: brandCss(theme) }} />;
}
