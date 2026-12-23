'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { CalendarHeart, Dices, Home, Sparkles } from 'lucide-react';

import { saveReferral } from '@/lib/me';

/** Barra inferior de la app de la clienta. */
export function SalonTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/m/${slug}`;

  // Enlace de "invita a una amiga": /m/<salon>?ref=<codigo>.
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref) saveReferral(ref);
  }, []);

  const tabs = [
    { href: base, label: 'Inicio', icon: Home },
    { href: `${base}/ideas`, label: 'Ideas', icon: Dices },
    { href: `${base}/agendar`, label: 'Agendar', icon: Sparkles },
    { href: `${base}/mis-citas`, label: 'Mis citas', icon: CalendarHeart },
  ];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border glass"
      aria-label="Secciones"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="mx-auto flex max-w-3xl items-center justify-around px-2 py-2">
        {tabs.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={
                'flex min-w-[68px] flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-medium transition ' +
                (active ? 'text-primary' : 'text-fg-muted hover:text-fg-soft')
              }
            >
              <Icon size={20} />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
