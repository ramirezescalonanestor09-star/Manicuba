'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useReloadOnReconnect } from '@/components/SyncStatus';
import { api } from '@/lib/api';
import { WeekCalendar } from '@/components/WeekCalendar';
import { fmtDateTime, fmtTime, statusLabel } from '@/lib/format';

interface Appt {
  id: string;
  startAt: string;
  endAt: string;
  status: string;
  priceFinal: number | null;
  currency: string | null;
  client: { id: string; fullName: string; phoneE164: string };
  service?: { name: string } | null;
  clientConfirmedAt?: string | null;
}

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'];
const STATUS_CHIP: Record<string, string> = {
  PENDING: 'chip-warning',
  CONFIRMED: 'chip-primary',
  COMPLETED: 'chip-success',
  CANCELLED: 'chip',
  NO_SHOW: 'chip',
};

function startOfWeek(d: Date): Date {
  const r = new Date(d);
  const diff = r.getDay();
  r.setHours(0, 0, 0, 0);
  r.setDate(r.getDate() - diff);
  return r;
}

export default function AgendaPage() {
  const [items, setItems] = useState<Appt[]>([]);
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeek(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);

  function load() {
    const from = new Date(weekStart);
    const to = new Date(weekStart);
    to.setDate(to.getDate() + 7);
    api<Appt[]>(`/appointments?from=${from.toISOString()}&to=${to.toISOString()}`)
      .then((list) => {
        setItems(list);
        // Deja guardado el detalle de las citas de hoy y manana (las que puede tener que
        // abrir o cobrar sin senal), no el de toda la semana en cada carga.
        const soon = Date.now() + 36 * 3600_000;
        list
          .filter((a) => new Date(a.endAt).getTime() > Date.now() - 12 * 3600_000 && new Date(a.startAt).getTime() < soon)
          .forEach((a) => api(`/appointments/${a.id}`).catch(() => undefined));
      })
      .catch(() => {});
  }
  useEffect(load, [weekStart]);
  useReloadOnReconnect(load);

  const list = useMemo(
    () => [...items].sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()),
    [items],
  );

  function shift(days: number) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + days);
    setWeekStart(d);
    setSelectedDay(null);
  }

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    return d;
  });
  const sameDay = (iso: string, d: Date) => new Date(iso).toDateString() === d.toDateString();
  const visible = selectedDay ? list.filter((a) => sameDay(a.startAt, selectedDay)) : list;
  const today = new Date();

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-bold">Agenda</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-icon" aria-label="Semana anterior" onClick={() => shift(-7)}>
            <ChevronLeft size={18} />
          </button>
          <span className="text-sm text-fg-soft">
            Semana del {weekStart.toLocaleDateString('es-CU', { day: 'numeric', month: 'short' })}
          </span>
          <button className="btn-icon" aria-label="Semana siguiente" onClick={() => shift(7)}>
            <ChevronRight size={18} />
          </button>
          <button
            className="btn-ghost px-3 text-sm"
            onClick={() => {
              setWeekStart(startOfWeek(new Date()));
              setSelectedDay(null);
            }}
          >
            Hoy
          </button>
          <Link href="/agenda/horario" className="btn-ghost whitespace-nowrap px-3 text-sm">
            Mi horario
          </Link>
          <Link href="/agenda/nueva" className="btn-primary whitespace-nowrap px-3 text-sm">
            <Plus size={16} /> Nueva cita
          </Link>
        </div>
      </header>

      {/* Movil: tira de dias (toca un dia para filtrar). */}
      <div className="grid grid-cols-7 gap-1 md:hidden">
        {days.map((d) => {
          const count = list.filter((a) => sameDay(a.startAt, d)).length;
          const active = selectedDay?.toDateString() === d.toDateString();
          const isToday = d.toDateString() === today.toDateString();
          return (
            <button
              key={d.toISOString()}
              onClick={() => setSelectedDay(active ? null : d)}
              className={
                'flex flex-col items-center rounded-2xl border py-2 text-xs transition ' +
                (active
                  ? 'border-primary bg-primary text-white'
                  : isToday
                    ? 'border-primary/50 bg-primary-soft text-fg'
                    : 'border-border bg-surface text-fg-soft')
              }
            >
              <span className="uppercase">{DAY_NAMES[d.getDay()]}</span>
              <span className="text-base font-bold">{d.getDate()}</span>
              <span
                className={
                  'mt-1 h-1.5 w-1.5 rounded-full ' +
                  (count === 0 ? 'bg-transparent' : active ? 'bg-white' : 'bg-primary')
                }
              />
            </button>
          );
        })}
      </div>

      {/* Escritorio: cuadricula semanal. */}
      <div className="hidden md:block">
        <WeekCalendar
          weekStart={weekStart}
          appointments={items}
          onSelect={(id) => (window.location.href = `/agenda/${id}`)}
        />
      </div>

      <h2 className="mt-6 font-display text-lg font-semibold">
        {selectedDay
          ? selectedDay.toLocaleDateString('es-CU', { weekday: 'long', day: 'numeric', month: 'long' })
          : 'Citas de la semana'}
      </h2>
      <div className="grid gap-2">
        {visible.length === 0 && (
          <p className="text-fg-muted">
            {selectedDay ? 'Sin citas este dia.' : 'Sin citas en la semana.'}
          </p>
        )}
        {visible.map((a) => (
          <Link key={a.id} href={`/agenda/${a.id}`} prefetch className="card card-hover">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-semibold">{a.client.fullName}</p>
              <span className={(STATUS_CHIP[a.status] ?? 'chip') + ' shrink-0'}>
                {statusLabel(a.status)}
              </span>
            </div>
            <p className="mt-1 text-sm text-fg-soft">
              {fmtDateTime(a.startAt)} – {fmtTime(a.endAt)}
            </p>
            <p className="mt-1 flex items-center justify-between text-sm">
              <span className="truncate text-fg-muted">
                {a.service?.name ?? 'Servicio a medida'}
                {a.clientConfirmedAt && a.status !== 'COMPLETED' && (
                  <span className="ml-2 font-medium text-emerald-600 dark:text-emerald-400">· confirmo que va</span>
                )}
              </span>
              {a.priceFinal != null && (
                <span className="shrink-0 font-semibold text-primary">
                  {a.priceFinal} {a.currency}
                </span>
              )}
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
