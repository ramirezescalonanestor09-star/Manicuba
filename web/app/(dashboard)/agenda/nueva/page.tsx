'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';

import { api, apiQueued } from '@/lib/api';
import { useToast } from '@/components/Toast';

interface Client {
  id: number;
  fullName: string;
  phoneE164: string;
}
interface Service {
  id: number;
  name: string;
  durationMin: number;
  priceCUP: number | null;
  priceMLC: number | null;
  priceUSD: number | null;
}
type Currency = 'CUP' | 'MLC' | 'USD';

function pad(n: number) {
  return String(n).padStart(2, '0');
}
function localDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function nextHour() {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d;
}

function NuevaCitaForm() {
  const router = useRouter();
  const search = useSearchParams();
  const toast = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = nextHour();
  const [form, setForm] = useState({
    clientId: search.get('clienta') ?? '',
    serviceId: '',
    date: localDate(start),
    time: `${pad(start.getHours())}:00`,
    durationMin: '60',
    priceFinal: '',
    currency: 'CUP' as Currency,
    notes: '',
  });

  useEffect(() => {
    api<Client[]>('/clients').then(setClients).catch(() => {});
    api<Service[]>('/services').then(setServices).catch(() => {});
  }, []);

  function priceOf(s: Service, cur: Currency) {
    return cur === 'CUP' ? s.priceCUP : cur === 'MLC' ? s.priceMLC : s.priceUSD;
  }

  function pickService(id: string) {
    const s = services.find((x) => String(x.id) === id);
    if (!s) {
      setForm({ ...form, serviceId: '' });
      return;
    }
    const price = priceOf(s, form.currency);
    setForm({
      ...form,
      serviceId: id,
      durationMin: String(s.durationMin),
      priceFinal: price != null ? String(price) : form.priceFinal,
    });
  }

  function pickCurrency(cur: Currency) {
    const s = services.find((x) => String(x.id) === form.serviceId);
    const price = s ? priceOf(s, cur) : null;
    setForm({ ...form, currency: cur, priceFinal: price != null ? String(price) : form.priceFinal });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const startAt = new Date(`${form.date}T${form.time}`);
    if (Number.isNaN(startAt.getTime())) {
      setError('Revisa la fecha y la hora');
      return;
    }
    const endAt = new Date(startAt.getTime() + Number(form.durationMin) * 60_000);
    const client = clients.find((c) => String(c.id) === form.clientId);
    setSaving(true);
    try {
      const res = await apiQueued<{ id: number }>('/appointments', {
        method: 'POST',
        json: {
          clientId: Number(form.clientId),
          serviceId: form.serviceId ? Number(form.serviceId) : null,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          priceFinal: form.priceFinal ? Number(form.priceFinal) : null,
          currency: form.currency,
          notes: form.notes,
        },
        label: `Cita nueva · ${client?.fullName ?? ''} · ${startAt.toLocaleString('es-CU', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
        })}`,
      });
      if (res.queued) {
        toast.show('Sin conexión: la cita quedó guardada en el teléfono y se enviará sola.');
        router.push('/agenda');
        return;
      }
      toast.success('Cita creada');
      router.push(`/agenda/${res.data.id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear la cita';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/agenda" className="inline-flex items-center gap-1 text-sm text-fg-soft hover:text-fg">
        <ChevronLeft size={16} /> Volver a la agenda
      </Link>
      <h1 className="font-display text-2xl font-bold">Nueva cita</h1>

      <form onSubmit={submit} className="card grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="clientId">
            Clienta
          </label>
          <select
            id="clientId"
            className="select"
            required
            value={form.clientId}
            onChange={(e) => setForm({ ...form, clientId: e.target.value })}
          >
            <option value="">Elige una clienta</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName} · {c.phoneE164}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-fg-muted">
            ¿No aparece?{' '}
            <Link href="/clientas" className="text-primary">
              Créala en Clientas
            </Link>
          </p>
        </div>

        <div className="sm:col-span-2">
          <label className="label" htmlFor="serviceId">
            Servicio
          </label>
          <select
            id="serviceId"
            className="select"
            value={form.serviceId}
            onChange={(e) => pickService(e.target.value)}
          >
            <option value="">Servicio a medida</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.durationMin} min
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="date">
            Fecha
          </label>
          <input
            id="date"
            type="date"
            className="input"
            required
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
          />
        </div>
        <div>
          <label className="label" htmlFor="time">
            Hora
          </label>
          <input
            id="time"
            type="time"
            className="input"
            required
            value={form.time}
            onChange={(e) => setForm({ ...form, time: e.target.value })}
          />
        </div>

        <div>
          <label className="label" htmlFor="durationMin">
            Duración (minutos)
          </label>
          <input
            id="durationMin"
            type="number"
            min="10"
            step="5"
            className="input"
            required
            value={form.durationMin}
            onChange={(e) => setForm({ ...form, durationMin: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <div>
            <label className="label" htmlFor="priceFinal">
              Precio
            </label>
            <input
              id="priceFinal"
              type="number"
              min="0"
              step="0.01"
              className="input"
              value={form.priceFinal}
              onChange={(e) => setForm({ ...form, priceFinal: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="currency">
              Moneda
            </label>
            <select
              id="currency"
              className="select"
              value={form.currency}
              onChange={(e) => pickCurrency(e.target.value as Currency)}
            >
              <option value="CUP">CUP</option>
              <option value="MLC">MLC</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className="label" htmlFor="notes">
            Notas
          </label>
          <input
            id="notes"
            className="input"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </div>

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 sm:col-span-2 dark:text-red-300">
            {error}
          </p>
        )}
        <button className="btn-primary sm:col-span-2" disabled={saving}>
          {saving ? 'Guardando...' : 'Crear cita'}
        </button>
      </form>
    </div>
  );
}

export default function NuevaCitaPage() {
  return (
    <Suspense fallback={null}>
      <NuevaCitaForm />
    </Suspense>
  );
}
