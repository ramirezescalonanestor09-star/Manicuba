import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, Clock, Dices, Sparkles, Zap } from 'lucide-react';

import { getPublicTenant } from '@/lib/public-tenant';
import { InstallSalonApp } from '@/components/InstallSalonApp';
import { SalonGallery } from '@/components/SalonGallery';
import { ThemeToggle } from '@/components/ThemeToggle';

export default async function PublicTenantPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tenant = await getPublicTenant(slug);
  if (!tenant) notFound();

  const isAvailableNow =
    tenant.availableNowUntil && new Date(tenant.availableNowUntil) > new Date();

  return (
    <div>
      <header className="sticky top-0 z-30 glass">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link href={`/m/${tenant.slug}`} className="flex min-w-0 items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary to-accent text-sm font-bold text-white">
              {tenant.businessName.slice(0, 1).toUpperCase()}
            </span>
            <span className="truncate font-bold">{tenant.businessName}</span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-28 pt-8 md:px-6">
        {/* Hero */}
        <section className="animate-fade-up text-center">
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-gradient-to-br from-primary to-accent text-3xl font-bold text-white shadow-lg">
            {tenant.businessName.slice(0, 1).toUpperCase()}
          </div>
          <h1 className="mt-5 font-display text-4xl font-bold tracking-tight md:text-5xl">
            {tenant.businessName}
          </h1>
          <p className="mt-1 text-fg-muted">por {tenant.ownerName}</p>
          {tenant.bio && (
            <p className="mx-auto mt-4 max-w-xl text-fg-soft">{tenant.bio}</p>
          )}

          {isAvailableNow && (
            <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-sm text-emerald-700 dark:text-emerald-300">
              <Zap size={14} className="animate-pulse" />
              Disponible ahora
              {tenant.availableNowNote ? <span>· {tenant.availableNowNote}</span> : null}
            </div>
          )}

          <Link
            className="btn-primary mt-7 text-base"
            href={`/m/${tenant.slug}/agendar`}
          >
            Pedir cotización
            <Sparkles size={16} />
          </Link>

          <InstallSalonApp businessName={tenant.businessName} />
        </section>

        <Link href={`/m/${tenant.slug}/ideas`} className="card card-hover mt-10 flex items-center gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
            <Dices size={22} />
          </span>
          <span className="min-w-0">
            <span className="block font-semibold">¿No sabes qué hacerte?</span>
            <span className="block text-sm text-fg-soft">Juega con colores y estilos, y mira ideas al azar.</span>
          </span>
        </Link>

        {tenant.services.length > 0 && (
          <section className="mt-14">
            <h2 className="font-display text-2xl font-bold tracking-tight">Servicios</h2>
            <div className="mt-4 grid gap-3">
              {tenant.services.map((s) => (
                <Link
                  key={s.id}
                  href={`/m/${tenant.slug}/agendar?servicio=${s.id}`}
                  className="card card-hover block"
                  aria-label={`Pedir ${s.name}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold">{s.name}</h3>
                      {s.description && (
                        <p className="mt-1 text-sm text-fg-soft">{s.description}</p>
                      )}
                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-fg-muted">
                        <Clock size={12} />
                        {s.durationMin} min
                      </p>
                    </div>
                    <div className="text-right text-sm font-medium">
                      {s.priceCUP != null && <p>{s.priceCUP.toLocaleString()} CUP</p>}
                      {s.priceMLC != null && <p className="text-fg-soft">{s.priceMLC} MLC</p>}
                      {s.priceUSD != null && <p className="text-fg-soft">{s.priceUSD} USD</p>}
                    </div>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary">
                    Pedir este servicio <ChevronRight size={16} />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {tenant.galleryItems.length > 0 && (
          <section className="mt-14">
            <h2 className="font-display text-2xl font-bold tracking-tight">Galería</h2>
            <p className="mt-1 text-sm text-fg-soft">
              Toca el corazón para guardar tus favoritos, o pide el que te guste.
            </p>
            <div className="mt-4">
              <SalonGallery slug={tenant.slug} items={tenant.galleryItems} />
            </div>
          </section>
        )}

        {tenant.careTips.length > 0 && (
          <section className="mt-14">
            <h2 className="font-display text-2xl font-bold tracking-tight">Consejos de cuidado</h2>
            <div className="mt-4 grid gap-3">
              {tenant.careTips.map((t) => (
                <article key={t.id} className="card">
                  <h3 className="font-semibold">{t.title}</h3>
                  <p className="mt-1 text-sm text-fg-soft">{t.body}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {(tenant.faqs?.length ?? 0) > 0 && (
          <section className="mt-14">
            <h2 className="font-display text-2xl font-bold tracking-tight">Preguntas frecuentes</h2>
            <div className="mt-4 grid gap-2">
              {tenant.faqs!.map((f, i) => (
                <details key={i} className="card group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold">
                    {f.q}
                    <span className="text-primary transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-2 whitespace-pre-line text-sm text-fg-soft">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        <section className="mt-14">
          <Link
            className="btn-primary w-full justify-center"
            href={`/m/${tenant.slug}/agendar`}
          >
            Pedir mi cotización ahora
          </Link>
        </section>
      </main>
    </div>
  );
}
