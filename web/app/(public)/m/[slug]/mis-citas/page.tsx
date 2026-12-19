'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CalendarHeart, Heart, KeyRound, Sparkles } from 'lucide-react';

import { publicApi } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtTime, statusLabel } from '@/lib/format';
import { forgetMe, getClientKey, getRequestTokens, saveClientKey } from '@/lib/me';
import { Skeleton } from '@/components/UI';
import { ThemeToggle } from '@/components/ThemeToggle';

interface Me {
  full: boolean;
  client: { fullName: string; loyaltyPoints: number } | null;
  loyalty: { every: number; discount: number };
  appointments: Array<{
    id: number;
    startAt: string;
    endAt: string;
    status: string;
    serviceName: string | null;
    priceFinal: number | null;
    currency: string | null;
    paid: boolean;
    amountPaid: number | null;
    requestToken: string | null;
  }>;
  requests: Array<{
    publicToken: string;
    status: string;
    description: string;
    createdAt: string;
    serviceName: string | null;
    image: string | null;
    quote: { amount: number; currency: string; validUntil: string | null } | null;
  }>;
}

const APPT_CHIP: Record<string, string> = {
  PENDING: 'chip-warning',
  CONFIRMED: 'chip-success',
  COMPLETED: 'chip',
};
const REQUEST_LABEL: Record<string, string> = {
  NEW: 'Recibida',
  REVIEWING: 'En revision',
  QUOTED: 'Cotizacion lista',
};

export default function MisCitasPage() {
  const params = useParams<{ slug: string }>();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [badLink, setBadLink] = useState(false);

  async function load() {
    setError(null);
    // Enlace personal: la llave llega tras el "#", que no viaja al servidor ni a registros.
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const fromLink = hash.get('k');
    if (fromLink) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    const key = fromLink || getClientKey();
    try {
      const data = await publicApi<Me>('/public/me', {
        method: 'POST',
        json: { clientKey: key || undefined, requestTokens: getRequestTokens() },
      });
      if (fromLink) {
        if (data.full) saveClientKey(fromLink);
        else setBadLink(true);
      }
      setMe(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar');
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function signOut() {
    forgetMe();
    setMe(null);
    load();
  }

  const now = Date.now();
  const upcoming = (me?.appointments ?? [])
    .filter((a) => new Date(a.endAt).getTime() >= now && ['PENDING', 'CONFIRMED'].includes(a.status))
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  const past = (me?.appointments ?? []).filter((a) => !upcoming.includes(a));
  const openRequests = (me?.requests ?? []).filter((r) => r.status in REQUEST_LABEL);
  const empty = me && me.appointments.length === 0 && me.requests.length === 0;
  const toNext = me?.client
    ? me.loyalty.every - (me.client.loyaltyPoints % me.loyalty.every)
    : null;

  return (
    <div>
      <header className="sticky top-0 z-30 glass">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <h1 className="font-display text-lg font-bold">Mis citas</h1>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 pb-28 pt-6 md:px-6">
        {error && (
          <div className="card text-center">
            <p className="text-fg-soft">{error}</p>
            <button onClick={load} className="btn-primary mt-3 text-sm">
              Reintentar
            </button>
          </div>
        )}

        {!me && !error && (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        )}

        {badLink && (
          <p className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
            Ese enlace ya no es valido. Pidele a tu manicuri que te envie uno nuevo.
          </p>
        )}

        {me?.client && (
          <section className="card flex items-center gap-4 bg-gradient-to-br from-primary-soft to-accent-soft">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-surface text-primary">
              <Heart size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-bold">Hola, {me.client.fullName.split(' ')[0]}</p>
              <p className="text-sm text-fg-soft">
                Tienes {me.client.loyaltyPoints} {me.client.loyaltyPoints === 1 ? 'punto' : 'puntos'}.
                {toNext != null &&
                  ` Te ${toNext === 1 ? 'falta 1 visita' : `faltan ${toNext} visitas`} para tu ${me.loyalty.discount}% de descuento.`}
              </p>
            </div>
          </section>
        )}

        {empty && (
          <section className="card text-center">
            <CalendarHeart size={28} className="mx-auto text-primary" />
            <p className="mt-3 font-semibold">Aqui veras tus citas</p>
            <p className="mt-1 text-sm text-fg-soft">
              Pide tu primera cotizacion y este telefono la recordara.
            </p>
            <Link href={`/m/${params.slug}/agendar`} className="btn-primary mt-4 text-sm">
              Pedir cotizacion <Sparkles size={14} />
            </Link>
          </section>
        )}

        {upcoming.length > 0 && (
          <section>
            <h2 className="font-display text-lg font-semibold">Proximas citas</h2>
            <div className="mt-2 grid gap-2">
              {upcoming.map((a) => (
                <article key={a.id} className="card">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{fmtDateTime(a.startAt)}</p>
                    <span className={(APPT_CHIP[a.status] ?? 'chip') + ' shrink-0'}>
                      {a.status === 'PENDING' ? 'Por confirmar' : statusLabel(a.status)}
                    </span>
                  </div>
                  <p className="mt-1 flex items-center justify-between gap-2 text-sm text-fg-soft">
                    <span className="truncate">
                      {a.serviceName ?? 'Servicio a medida'} · hasta {fmtTime(a.endAt)}
                    </span>
                    {a.priceFinal != null && (
                      <span className="shrink-0 font-semibold text-primary">
                        {a.priceFinal} {a.currency}
                      </span>
                    )}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {openRequests.length > 0 && (
          <section>
            <h2 className="font-display text-lg font-semibold">Solicitudes en curso</h2>
            <div className="mt-2 grid gap-2">
              {openRequests.map((r) => (
                <Link key={r.publicToken} href={`/r/${r.publicToken}`} className="card card-hover flex gap-3">
                  {r.image && (
                    <img
                      src={`/files/${r.image}`}
                      alt=""
                      className="h-16 w-16 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm text-fg-muted">{fmtDate(r.createdAt)}</p>
                      <span className={(r.status === 'QUOTED' ? 'chip-warning' : 'chip') + ' shrink-0'}>
                        {REQUEST_LABEL[r.status]}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm">{r.description}</p>
                    {r.quote && r.status === 'QUOTED' && (
                      <p className="mt-1 text-sm font-semibold text-primary">
                        {r.quote.amount} {r.quote.currency} · toca para responder
                      </p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {past.length > 0 && (
          <section>
            <h2 className="font-display text-lg font-semibold">Anteriores</h2>
            <div className="mt-2 grid gap-2">
              {past.map((a) => (
                <article key={a.id} className="card flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{fmtDate(a.startAt)}</p>
                    <p className="truncate text-sm text-fg-soft">
                      {a.serviceName ?? 'Servicio a medida'}
                    </p>
                  </div>
                  <span className="shrink-0 text-right text-sm text-fg-muted">
                    {a.paid ? `Pagada · ${a.amountPaid} ${a.currency}` : statusLabel(a.status)}
                  </span>
                </article>
              ))}
            </div>
          </section>
        )}

        {me && !me.full && !empty && (
          <p className="flex items-start gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-fg-soft">
            <KeyRound size={18} className="mt-0.5 shrink-0 text-primary" />
            Este telefono solo muestra lo que pediste desde aqui. Para ver todo tu historial y tus
            puntos, pidele a tu manicuri tu enlace personal.
          </p>
        )}

        {me?.full && (
          <p className="text-center text-xs text-fg-muted">
            ¿No es tu telefono?{' '}
            <button onClick={signOut} className="text-primary underline">
              Olvidar mis datos aqui
            </button>
          </p>
        )}
      </main>
    </div>
  );
}
