'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  ChevronLeft,
  Heart,
  Mail,
  KeyRound,
  MessageCircle,
  Phone,
} from 'lucide-react';

import { api } from '@/lib/api';
import { siteUrl } from '@/lib/hosts';
import { loadSession } from '@/lib/auth';
import { whatsappLink } from '@/lib/share-links';
import { useToast } from '@/components/Toast';
import { fmtDate, fmtDateTime, statusLabel } from '@/lib/format';
import { EmptyState, Skeleton } from '@/components/UI';
import { useReloadOnReconnect } from '@/components/SyncStatus';

interface History {
  accessToken: string;
  referredCount: number;
  referredBy: string | null;
  client: {
    id: number;
    fullName: string;
    phoneE164: string;
    email: string | null;
    notesPrivate: string | null;
    allergies: string | null;
    preferences: string | null;
    loyaltyPoints: number;
    birthday: string | null;
  };
  stats: {
    completedAppointments: number;
    totalAppointments: number;
    totalRequests: number;
    lastVisit: string | null;
    paid: Record<string, number>;
  };
  appointments: Array<{
    id: number;
    startAt: string;
    status: string;
    priceFinal: number | null;
    amountPaid: number | null;
    tipAmount: number | null;
    currency: string | null;
    paidAt: string | null;
    service: { name: string } | null;
  }>;
  requests: Array<{
    id: number;
    status: string;
    description: string;
    createdAt: string;
    images: Array<{ storageKey: string }>;
    quote: { amount: number; currency: string } | null;
  }>;
}

const APPT_CHIP: Record<string, string> = {
  PENDING: 'chip-warning',
  CONFIRMED: 'chip-primary',
  COMPLETED: 'chip-success',
};

export default function ClientaDetail() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  function load() {
    api<History>(`/clients/${params.id}/history`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }
  useEffect(load, [params.id]);
  useReloadOnReconnect(load);

  if (error && !data) {
    return <EmptyState title="No se pudo abrir la ficha" description={error} />;
  }
  if (!data) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const { client, stats, appointments, requests } = data;
  const paid = Object.entries(stats.paid);
  const waNumber = client.phoneE164.replace(/\D/g, '');
  const session = loadSession();
  const personalLink = `${siteUrl()}/m/${session?.tenant.slug}/mis-citas#k=${data.accessToken}`;
  const linkMessage = `¡Hola ${client.fullName.split(' ')[0]}! Este es tu enlace personal de ${session?.tenant.businessName}. Ábrelo y guárdalo en tu teléfono para ver tus citas y tus puntos:\n${personalLink}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(personalLink);
      toast.success('Enlace copiado');
    } catch {
      toast.error('No se pudo copiar');
    }
  }

  async function resetLink() {
    try {
      const res = await api<{ accessToken: string }>(`/clients/${client.id}/reset-access`, {
        method: 'POST',
      });
      setData({ ...data!, accessToken: res.accessToken });
      toast.success('Enlace renovado: el anterior ya no funciona');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo renovar');
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/clientas" className="inline-flex items-center gap-1 text-sm text-fg-soft hover:text-fg">
        <ChevronLeft size={16} /> Volver a clientas
      </Link>

      <header>
        <h1 className="font-display text-3xl font-bold tracking-tight">{client.fullName}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="chip">
            <Heart size={12} /> {client.loyaltyPoints} pts
          </span>
          {client.birthday && (
            <span className="chip">
              Cumple:{' '}
              {new Date(client.birthday + 'T12:00:00').toLocaleDateString('es-CU', {
                day: 'numeric',
                month: 'long',
              })}
            </span>
          )}
          {data.referredBy && <span className="chip">La invitó {data.referredBy}</span>}
          {data.referredCount > 0 && (
            <span className="chip-success">Invitó a {data.referredCount}</span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={`tel:${client.phoneE164}`} className="btn-ghost text-sm">
            <Phone size={14} /> {client.phoneE164}
          </a>
          <a
            href={`https://wa.me/${waNumber}`}
            target="_blank"
            rel="noreferrer"
            className="btn-ghost text-sm"
          >
            <MessageCircle size={14} /> WhatsApp
          </a>
          {client.email && (
            <a href={`mailto:${client.email}`} className="btn-ghost text-sm">
              <Mail size={14} /> Correo
            </a>
          )}
          <Link href={`/agenda/nueva?clienta=${client.id}`} className="btn-primary text-sm">
            <CalendarPlus size={14} /> Nueva cita
          </Link>
        </div>
      </header>

      <section className="card space-y-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <KeyRound size={16} className="text-primary" /> Enlace personal de la clienta
        </h2>
        <p className="text-sm text-fg-soft">
          Con este enlace ve sus citas, cotizaciones y puntos en tu app, sin contraseña. Envíaselo
          solo a ella.
        </p>
        <div className="flex flex-wrap gap-2">
          <a
            href={whatsappLink(client.phoneE164, linkMessage)}
            target="_blank"
            rel="noreferrer"
            className="btn-primary text-sm"
          >
            <MessageCircle size={14} /> Enviar por WhatsApp
          </a>
          <button onClick={copyLink} className="btn-ghost text-sm">
            Copiar enlace
          </button>
          <button onClick={resetLink} className="btn-ghost text-sm">
            Renovar enlace
          </button>
        </div>
      </section>

      {client.allergies && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <p>
            <strong>Alergias:</strong> {client.allergies}
          </p>
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card">
          <p className="text-xs uppercase text-fg-muted">Visitas</p>
          <p className="mt-1 text-2xl font-bold">{stats.completedAppointments}</p>
        </div>
        <div className="card">
          <p className="text-xs uppercase text-fg-muted">Última visita</p>
          <p className="mt-1 text-sm font-semibold">
            {stats.lastVisit ? fmtDate(stats.lastVisit) : 'Aún no'}
          </p>
        </div>
        <div className="card">
          <p className="text-xs uppercase text-fg-muted">Total pagado</p>
          <p className="mt-1 text-sm font-semibold">
            {paid.length ? paid.map(([cur, n]) => `${n} ${cur}`).join(' · ') : '—'}
          </p>
        </div>
        <div className="card">
          <p className="text-xs uppercase text-fg-muted">Solicitudes</p>
          <p className="mt-1 text-2xl font-bold">{stats.totalRequests}</p>
        </div>
      </section>

      {(client.preferences || client.notesPrivate) && (
        <section className="card space-y-2 text-sm">
          {client.preferences && (
            <p>
              <strong>Preferencias:</strong> {client.preferences}
            </p>
          )}
          {client.notesPrivate && (
            <p>
              <strong>Notas privadas:</strong> {client.notesPrivate}
            </p>
          )}
        </section>
      )}

      <section>
        <h2 className="font-display text-lg font-semibold">Citas</h2>
        <div className="mt-2 grid gap-2">
          {appointments.length === 0 && <p className="text-fg-muted">Todavía no tiene citas.</p>}
          {appointments.map((a) => (
            <Link key={a.id} href={`/agenda/${a.id}`} className="card card-hover">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-semibold">{fmtDateTime(a.startAt)}</p>
                <span className={(APPT_CHIP[a.status] ?? 'chip') + ' shrink-0'}>
                  {statusLabel(a.status)}
                </span>
              </div>
              <p className="mt-1 flex items-center justify-between text-sm">
                <span className="truncate text-fg-muted">{a.service?.name ?? 'Servicio a medida'}</span>
                <span className="shrink-0 font-semibold text-primary">
                  {a.paidAt
                    ? `Pago ${a.amountPaid} ${a.currency}${a.tipAmount ? ` + ${a.tipAmount} propina` : ''}`
                    : a.priceFinal != null
                      ? `${a.priceFinal} ${a.currency}`
                      : ''}
                </span>
              </p>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-display text-lg font-semibold">Solicitudes y cotizaciones</h2>
        <div className="mt-2 grid gap-2">
          {requests.length === 0 && <p className="text-fg-muted">No ha enviado solicitudes.</p>}
          {requests.map((r) => (
            <Link key={r.id} href={`/solicitudes/${r.id}`} className="card card-hover flex gap-3">
              {r.images[0] && (
                <img
                  src={`/files/${r.images[0].storageKey}`}
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-xl object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-fg-soft">{fmtDate(r.createdAt)}</p>
                  <span className="chip shrink-0">{statusLabel(r.status)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm">{r.description}</p>
                {r.quote && (
                  <p className="mt-1 text-sm font-semibold text-primary">
                    Cotizado: {r.quote.amount} {r.quote.currency}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
