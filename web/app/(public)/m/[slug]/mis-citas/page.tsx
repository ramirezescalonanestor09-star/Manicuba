'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BellRing, Cake, CalendarHeart, Gift, Heart, KeyRound, Sparkles, Users } from 'lucide-react';

import { publicApi } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtTime, statusLabel } from '@/lib/format';
import {
  forgetMe,
  getClientKey,
  getFavorites,
  getRequestTokens,
  saveClientKey,
} from '@/lib/me';
import { SalonGallery, type GalleryPhoto } from '@/components/SalonGallery';
import { useToast } from '@/components/Toast';
import { SlotPicker } from '@/components/SlotPicker';
import { Skeleton } from '@/components/UI';
import { ThemeToggle } from '@/components/ThemeToggle';

interface Me {
  full: boolean;
  client: {
    fullName: string;
    loyaltyPoints: number;
    birthday: string | null;
    birthdayWeek: boolean;
    referralCode: string;
    referredCount: number;
    daysSinceLastVisit: number | null;
    retouchDue: boolean;
  } | null;
  loyalty: {
    every: number;
    discount: number;
    birthdayDiscount: number;
    referralPoints: number;
    retouchDays: number;
  };
  waitlist: { canJoin: boolean; joined: boolean; offerStartAt: string | null };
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
    photo: string | null;
    serviceId?: number | null;
    clientConfirmedAt?: string | null;
    canChange?: boolean;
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
  REVIEWING: 'En revisión',
  QUOTED: 'Cotización lista',
};

export default function MisCitasPage() {
  const params = useParams<{ slug: string }>();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [badLink, setBadLink] = useState(false);
  const [salon, setSalon] = useState<{
    galleryItems: GalleryPhoto[];
    careTips: Array<{ id: number; title: string; body: string }>;
  } | null>(null);
  const [hasFavorites, setHasFavorites] = useState(false);
  const [bday, setBday] = useState({ day: '', month: '' });
  const toast = useToast();

  const identity = () => ({
    clientKey: getClientKey() || undefined,
    requestTokens: getRequestTokens(),
  });

  const [moving, setMoving] = useState<{ id: number; slot: string } | null>(null);
  const [busy, setBusy] = useState(false);

  /** Confirmar, cancelar o cambiar de hora una cita propia. */
  async function apptAction(id: number, action: 'confirm' | 'cancel' | 'reschedule', slot?: string) {
    if (action === 'cancel' && !window.confirm('¿Cancelar esta cita? La hora quedará libre para otra clienta.')) return;
    setBusy(true);
    try {
      await publicApi(`/public/me/appointments/${id}/${action}`, {
        method: 'POST',
        json: { ...identity(), slot },
      });
      toast.success(
        action === 'confirm' ? 'Listo, tu manicuri sabe que vas' : action === 'cancel' ? 'Cita cancelada' : 'Cita cambiada',
      );
      setMoving(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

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
    setHasFavorites(getFavorites().length > 0);
    publicApi<typeof salon>(`/public/tenants/${params.slug}`)
      .then(setSalon)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function setWaitlist(join: boolean) {
    try {
      await publicApi('/public/me/waitlist', { method: 'POST', json: { ...identity(), join } });
      toast.success(join ? 'Te avisaremos si se libera un hueco' : 'Saliste de la lista de espera');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar');
    }
  }

  async function saveBirthday(e: React.FormEvent) {
    e.preventDefault();
    try {
      await publicApi('/public/me/birthday', {
        method: 'POST',
        json: { ...identity(), day: Number(bday.day), month: Number(bday.month) },
      });
      toast.success('Guardado. Te esperamos en tu cumpleaños');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar');
    }
  }

  async function invite() {
    if (!me?.client) return;
    const url = `${window.location.origin}/m/${params.slug}?ref=${me.client.referralCode}`;
    const text = 'Te recomiendo a mi manicuri. Pide tu cita aquí:';
    try {
      if (navigator.share) {
        await navigator.share({ text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast.success('Enlace copiado: pégalo en el chat de tu amiga');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') toast.error('No se pudo compartir');
    }
  }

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
  const every = me?.loyalty.every ?? 10;
  const points = me?.client?.loyaltyPoints ?? 0;
  const rewardReady = points > 0 && points % every === 0;
  const stamps = rewardReady ? every : points % every;
  const diary = (me?.appointments ?? []).filter((a) => a.photo);
  const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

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
            Ese enlace ya no es válido. Pídele a tu manicuri que te envíe uno nuevo.
          </p>
        )}

        {me?.waitlist.offerStartAt && (
          <section className="card border-primary/40 bg-primary-soft">
            <p className="flex items-center gap-2 font-semibold">
              <BellRing size={18} className="text-primary" /> Se liberó un hueco
            </p>
            <p className="mt-1 text-sm text-fg-soft">
              {fmtDateTime(me.waitlist.offerStartAt)} — pídelo antes de que lo tome otra clienta.
            </p>
            <Link
              href={`/m/${params.slug}/agendar?hueco=${encodeURIComponent(me.waitlist.offerStartAt)}`}
              className="btn-primary mt-3 text-sm"
            >
              Lo quiero
            </Link>
          </section>
        )}

        {me?.client?.birthdayWeek && me.loyalty.birthdayDiscount > 0 && (
          <section className="card flex items-start gap-3 bg-gradient-to-br from-primary-soft to-accent-soft">
            <Cake size={22} className="mt-0.5 shrink-0 text-primary" />
            <div>
              <p className="font-semibold">Feliz cumpleaños, {me.client.fullName.split(' ')[0]}</p>
              <p className="text-sm text-fg-soft">
                Esta semana tienes {me.loyalty.birthdayDiscount}% de descuento en tu cita.
              </p>
            </div>
          </section>
        )}

        {me?.client?.retouchDue && (
          <section className="card">
            <p className="font-semibold">¿Te toca el retoque?</p>
            <p className="mt-1 text-sm text-fg-soft">
              Tu última visita fue hace {me.client.daysSinceLastVisit} días.
            </p>
            <Link href={`/m/${params.slug}/agendar`} className="btn-primary mt-3 text-sm">
              Agendar <Sparkles size={14} />
            </Link>
          </section>
        )}

        {me?.client && (
          <section className="card bg-gradient-to-br from-primary-soft to-accent-soft">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-surface text-primary">
                <Heart size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold">Hola, {me.client.fullName.split(' ')[0]}</p>
                <p className="text-sm text-fg-soft">
                  {rewardReady
                    ? `Tarjeta completa: tienes ${me.loyalty.discount}% de descuento en tu próxima cita.`
                    : `${every - stamps === 1 ? 'Te falta 1 visita' : `Te faltan ${every - stamps} visitas`} para tu ${me.loyalty.discount}% de descuento.`}
                </p>
              </div>
            </div>
            <div
              className="mt-4 grid gap-2"
              style={{ gridTemplateColumns: `repeat(${Math.min(every, 5)}, minmax(0, 1fr))` }}
              role="img"
              aria-label={`Tarjeta de sellos: ${stamps} de ${every}`}
            >
              {Array.from({ length: every }, (_, i) => (
                <span
                  key={i}
                  className={
                    'grid aspect-square place-items-center rounded-2xl border-2 ' +
                    (i < stamps
                      ? 'border-primary bg-primary text-white'
                      : 'border-dashed border-primary/40 bg-surface/60 text-primary/40')
                  }
                >
                  {i === every - 1 ? <Gift size={18} /> : <Heart size={16} fill={i < stamps ? 'currentColor' : 'none'} />}
                </span>
              ))}
            </div>
            <p className="mt-2 text-xs text-fg-muted">{points} {points === 1 ? 'punto' : 'puntos'} en total</p>
          </section>
        )}

        {empty && (
          <section className="card text-center">
            <CalendarHeart size={28} className="mx-auto text-primary" />
            <p className="mt-3 font-semibold">Aquí verás tus citas</p>
            <p className="mt-1 text-sm text-fg-soft">
              Pide tu primera cotización y este teléfono la recordará.
            </p>
            <Link href={`/m/${params.slug}/agendar`} className="btn-primary mt-4 text-sm">
              Pedir cotización <Sparkles size={14} />
            </Link>
          </section>
        )}

        {upcoming.length > 0 && (
          <section>
            <h2 className="font-display text-lg font-semibold">Próximas citas</h2>
            <div className="mt-2 grid gap-2">
              {upcoming.map((a) => (
                <article key={a.id} className="card min-w-0">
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
                  {a.clientConfirmedAt && (
                    <p className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      Ya avisaste que vas
                    </p>
                  )}
                  {moving?.id === a.id ? (
                    <div className="mt-3 border-t border-border pt-3">
                      <p className="mb-2 text-sm font-semibold">Elige la nueva hora</p>
                      <SlotPicker
                        slug={params.slug}
                        serviceId={a.serviceId}
                        value={moving.slot}
                        onChange={(iso) => setMoving({ id: a.id, slot: iso })}
                      />
                      <div className="mt-3 flex gap-2">
                        <button
                          className="btn-primary flex-1"
                          disabled={busy || !moving.slot}
                          onClick={() => apptAction(a.id, 'reschedule', moving.slot)}
                        >
                          Cambiar a esa hora
                        </button>
                        <button className="btn-ghost" disabled={busy} onClick={() => setMoving(null)}>
                          Dejarla igual
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {!a.clientConfirmedAt && (
                        <button className="btn-primary px-3 py-2 text-sm" disabled={busy} onClick={() => apptAction(a.id, 'confirm')}>
                          Confirmo que voy
                        </button>
                      )}
                      {a.canChange ? (
                        <>
                          <button className="btn-ghost px-3 py-2 text-sm" disabled={busy} onClick={() => setMoving({ id: a.id, slot: '' })}>
                            Cambiar hora
                          </button>
                          <button className="btn-ghost px-3 py-2 text-sm text-red-600" disabled={busy} onClick={() => apptAction(a.id, 'cancel')}>
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <p className="w-full text-xs text-fg-muted">
                          Para cambiarla o cancelarla ya tienes que escribirle a tu manicuri.
                        </p>
                      )}
                    </div>
                  )}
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

        {me?.waitlist.canJoin && !me.waitlist.offerStartAt && (
          <section className="card flex items-center gap-3">
            <BellRing size={20} className="shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Lista de espera</p>
              <p className="text-sm text-fg-soft">
                {me.waitlist.joined
                  ? 'Estás en la lista: aquí verás el hueco cuando alguien cancele.'
                  : '¿No hay hueco pronto? Te avisamos si alguien cancela.'}
              </p>
            </div>
            <button
              onClick={() => setWaitlist(!me.waitlist.joined)}
              className={(me.waitlist.joined ? 'btn-ghost' : 'btn-primary') + ' shrink-0 text-sm'}
            >
              {me.waitlist.joined ? 'Salir' : 'Avisarme'}
            </button>
          </section>
        )}

        {diary.length > 0 && (
          <section>
            <h2 className="font-display text-lg font-semibold">Mi diario de uñas</h2>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {diary.map((a) => (
                <figure key={a.id} className="overflow-hidden rounded-2xl border border-border bg-surface">
                  <img
                    src={`/files/${a.photo}`}
                    alt={`Uñas del ${fmtDate(a.startAt)}`}
                    className="aspect-square w-full object-cover"
                  />
                  <figcaption className="px-3 py-2 text-xs text-fg-soft">
                    {fmtDate(a.startAt)}
                    {a.serviceName ? ` · ${a.serviceName}` : ''}
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        {salon && hasFavorites && (
          <section>
            <h2 className="font-display text-lg font-semibold">Mis favoritos</h2>
            <div className="mt-2">
              <SalonGallery slug={params.slug} items={salon.galleryItems} onlyFavorites />
            </div>
          </section>
        )}

        {me?.client && me.loyalty.referralPoints > 0 && (
          <section className="card flex items-center gap-3">
            <Users size={20} className="shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Invita a una amiga</p>
              <p className="text-sm text-fg-soft">
                Ganas {me.loyalty.referralPoints} {me.loyalty.referralPoints === 1 ? 'punto' : 'puntos'} cuando
                complete su primera cita.
                {me.client.referredCount > 0 &&
                  ` Ya invitaste a ${me.client.referredCount}.`}
              </p>
            </div>
            <button onClick={invite} className="btn-primary shrink-0 text-sm">
              Invitar
            </button>
          </section>
        )}

        {me?.client && !me.client.birthday && (
          <form onSubmit={saveBirthday} className="card space-y-3">
            <p className="flex items-center gap-2 font-semibold">
              <Cake size={18} className="text-primary" /> ¿Cuándo es tu cumpleaños?
            </p>
            <p className="text-sm text-fg-soft">
              {me.loyalty.birthdayDiscount > 0
                ? `Dínoslo y tendrás ${me.loyalty.birthdayDiscount}% de descuento esa semana.`
                : 'Dínoslo para tenerte un detalle ese día.'}
            </p>
            <div className="flex gap-2">
              <input
                id="bday-day"
                className="input w-24"
                type="number"
                min="1"
                max="31"
                placeholder="Día"
                aria-label="Día"
                required
                value={bday.day}
                onChange={(e) => setBday({ ...bday, day: e.target.value })}
              />
              <select
                id="bday-month"
                className="select flex-1"
                aria-label="Mes"
                required
                value={bday.month}
                onChange={(e) => setBday({ ...bday, month: e.target.value })}
              >
                <option value="">Mes</option>
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <button className="btn-primary text-sm">Guardar</button>
            </div>
          </form>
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

        {salon && salon.careTips.length > 0 && (
          <section>
            <h2 className="font-display text-lg font-semibold">Consejos de tu manicuri</h2>
            <div className="mt-2 grid gap-2">
              {salon.careTips.map((t) => (
                <article key={t.id} className="card">
                  <p className="font-semibold">{t.title}</p>
                  <p className="mt-1 text-sm text-fg-soft">{t.body}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {me && !me.full && !empty && (
          <p className="flex items-start gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-fg-soft">
            <KeyRound size={18} className="mt-0.5 shrink-0 text-primary" />
            Este teléfono solo muestra lo que pediste desde aquí. Para ver todo tu historial y tus
            puntos, pídele a tu manicuri tu enlace personal.
          </p>
        )}

        {me?.full && (
          <p className="text-center text-xs text-fg-muted">
            ¿No es tu teléfono?{' '}
            <button onClick={signOut} className="text-primary underline">
              Olvidar mis datos aquí
            </button>
          </p>
        )}
      </main>
    </div>
  );
}
