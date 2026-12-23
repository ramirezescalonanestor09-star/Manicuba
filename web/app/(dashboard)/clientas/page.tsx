'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { CardSkeleton, EmptyState } from '@/components/UI';
import { useToast } from '@/components/Toast';
import { whatsappLink } from '@/lib/share-links';
import { loadSession } from '@/lib/auth';
import { fmtTime } from '@/lib/format';
import { siteUrl } from '@/lib/hosts';

interface Client {
  id: string;
  fullName: string;
  phoneE164: string;
  email: string | null;
  loyaltyPoints: number;
}

interface ReminderClient {
  id: number;
  fullName: string;
  phoneE164: string;
  daysSinceLastVisit?: number;
  requestId?: number;
  publicToken?: string;
  daysWaiting?: number;
  appointmentId?: number;
  startAt?: string;
}
interface Reminders {
  retouch: ReminderClient[];
  birthdays: ReminderClient[];
  quotesWaiting?: ReminderClient[];
  toSchedule?: ReminderClient[];
  unconfirmedTomorrow?: ReminderClient[];
  retouchDays: number;
  birthdayDiscount: number;
}

export default function ClientasPage() {
  const [items, setItems] = useState<Client[] | null>(null);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', notesPrivate: '' });
  const toast = useToast();
  const [reminders, setReminders] = useState<Reminders | null>(null);
  useEffect(() => {
    api<Reminders>('/clients/reminders').then(setReminders).catch(() => undefined);
  }, []);
  const salon = loadSession()?.tenant.businessName ?? 'el salón';

  async function load() {
    setItems(null);
    try {
      const data = await api<Client[]>(
        `/clients${search ? `?search=${encodeURIComponent(search)}` : ''}`,
      );
      setItems(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
      setItems([]);
    }
  }

  useEffect(() => {
    load().catch(() => {});
  }, [search]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/clients', { method: 'POST', json: form });
      setForm({ fullName: '', phone: '', email: '', notesPrivate: '' });
      setCreating(false);
      toast.success('Clienta creada');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-primary">Clientas</h1>
        <button onClick={() => setCreating(!creating)} className="btn-primary">
          {creating ? 'Cerrar' : 'Nueva clienta'}
        </button>
      </header>

      {creating && (
        <form onSubmit={create} className="card grid gap-3 sm:grid-cols-2">
          <input
            className="input"
            placeholder="Nombre completo"
            required
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          />
          <input
            className="input"
            placeholder="Teléfono"
            required
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <input
            className="input"
            placeholder="Correo (opcional)"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <input
            className="input"
            placeholder="Notas privadas"
            value={form.notesPrivate}
            onChange={(e) => setForm({ ...form, notesPrivate: e.target.value })}
          />
          <button className="btn-primary sm:col-span-2">Guardar</button>
        </form>
      )}

      {reminders && reminders.retouch.length + reminders.birthdays.length + (reminders.quotesWaiting?.length ?? 0) + (reminders.toSchedule?.length ?? 0) + (reminders.unconfirmedTomorrow?.length ?? 0) > 0 && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Para escribirles hoy</h2>
          {(reminders.toSchedule ?? []).map((c) => (
            <div key={`s${c.requestId}`} className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-sm">
                <strong>{c.fullName}</strong> aceptó y falta ponerle hora
              </p>
              <Link className="btn-ghost shrink-0 text-xs" href={`/solicitudes/${c.requestId}`}>
                Agendar
              </Link>
            </div>
          ))}
          {(reminders.unconfirmedTomorrow ?? []).map((c) => (
            <div key={`u${c.appointmentId}`} className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-sm">
                <strong>{c.fullName}</strong> · mañana {fmtTime(c.startAt!)}, sin confirmar
              </p>
              <a
                className="btn-ghost shrink-0 text-xs"
                target="_blank"
                rel="noreferrer"
                href={whatsappLink(
                  c.phoneE164,
                  `¡Hola ${c.fullName.split(' ')[0]}! Te espero mañana a las ${fmtTime(c.startAt!)} en ${salon}. ¿Me confirmas que vienes?`,
                )}
              >
                Preguntar
              </a>
            </div>
          ))}
          {(reminders.quotesWaiting ?? []).map((c) => (
            <div key={`q${c.requestId}`} className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-sm">
                <strong>{c.fullName}</strong> · cotización sin respuesta hace {c.daysWaiting}{' '}
                {c.daysWaiting === 1 ? 'día' : 'días'}
              </p>
              <a
                className="btn-ghost shrink-0 text-xs"
                target="_blank"
                rel="noreferrer"
                href={whatsappLink(
                  c.phoneE164,
                  `¡Hola ${c.fullName.split(' ')[0]}! Te dejé la cotización de ${salon} aquí: ${siteUrl()}/r/${c.publicToken} ¿Te reservo la cita?`,
                )}
              >
                Recordar
              </a>
            </div>
          ))}
          {reminders.birthdays.map((c) => (
            <div key={`b${c.id}`} className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-sm">
                <strong>{c.fullName}</strong> cumple esta semana
              </p>
              <a
                className="btn-ghost shrink-0 text-xs"
                target="_blank"
                rel="noreferrer"
                href={whatsappLink(
                  c.phoneE164,
                  `¡Feliz cumpleaños, ${c.fullName.split(' ')[0]}! En ${salon} ${
                    reminders.birthdayDiscount > 0
                      ? `tienes ${reminders.birthdayDiscount}% de descuento esta semana.`
                      : 'te esperamos con un detalle.'
                  }`,
                )}
              >
                Felicitar
              </a>
            </div>
          ))}
          {reminders.retouch.map((c) => (
            <div key={`r${c.id}`} className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-sm">
                <strong>{c.fullName}</strong> · hace {c.daysSinceLastVisit} días de su última visita
              </p>
              <a
                className="btn-ghost shrink-0 text-xs"
                target="_blank"
                rel="noreferrer"
                href={whatsappLink(
                  c.phoneE164,
                  `¡Hola ${c.fullName.split(' ')[0]}! Ya pasaron unas semanas desde tu última visita a ${salon}. ¿Te agendo el retoque?`,
                )}
              >
                Recordar
              </a>
            </div>
          ))}
        </section>
      )}

      <input
        className="input"
        placeholder="Buscar por nombre, teléfono o correo..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="grid gap-2">
        {items === null && <CardSkeleton rows={3} />}
        {items && items.length === 0 && (
          <EmptyState
            title="Sin clientas"
            description="Cuando una clienta llene tu formulario público aparecerá aquí."
          />
        )}
        {items?.map((c) => (
          <Link
            key={c.id}
            href={`/clientas/${c.id}`}
            className="card card-hover flex items-center justify-between"
          >
            <div>
              <p className="font-semibold text-fg">{c.fullName}</p>
              <p className="text-sm text-fg-soft">
                {c.phoneE164}
                {c.email ? ` · ${c.email}` : ''}
              </p>
            </div>
            <span
              className={
                'rounded-full px-3 py-1 text-xs ' +
                (c.loyaltyPoints >= 10
                  ? 'bg-emerald-200 text-emerald-900'
                  : 'bg-primary-soft text-primary')
              }
            >
              {c.loyaltyPoints >= 10 ? '★ ' : ''}
              {c.loyaltyPoints} pts
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
