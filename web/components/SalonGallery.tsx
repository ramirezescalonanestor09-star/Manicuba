'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Heart, Sparkles } from 'lucide-react';

import { getFavorites, toggleFavorite } from '@/lib/me';

export interface GalleryPhoto {
  id: string | number;
  storageKey: string;
  caption: string | null;
}

/** Portafolio del salon: la clienta guarda sus favoritos y pide "quiero este". */
export function SalonGallery({
  slug,
  items,
  onlyFavorites = false,
}: {
  slug: string;
  items: GalleryPhoto[];
  onlyFavorites?: boolean;
}) {
  const [favorites, setFavorites] = useState<string[]>([]);
  useEffect(() => setFavorites(getFavorites()), []);

  const shown = onlyFavorites ? items.filter((g) => favorites.includes(String(g.id))) : items;
  if (shown.length === 0) return null;

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {shown.map((g) => {
        const id = String(g.id);
        const fav = favorites.includes(id);
        return (
          <figure key={id} className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="relative">
              <img
                src={`/files/${g.storageKey}`}
                alt={g.caption ?? 'Trabajo del salón'}
                loading="lazy"
                className="aspect-square w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setFavorites(toggleFavorite(id))}
                aria-pressed={fav}
                aria-label={fav ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-primary shadow"
              >
                <Heart size={18} fill={fav ? 'currentColor' : 'none'} />
              </button>
            </div>
            {g.caption && (
              <figcaption className="truncate px-3 pt-2 text-xs text-fg-soft">{g.caption}</figcaption>
            )}
            <div className="p-2">
              <Link
                href={`/m/${slug}/agendar?diseno=${id}`}
                className="btn-ghost w-full justify-center text-xs"
              >
                <Sparkles size={13} /> Quiero este
              </Link>
            </div>
          </figure>
        );
      })}
    </div>
  );
}
