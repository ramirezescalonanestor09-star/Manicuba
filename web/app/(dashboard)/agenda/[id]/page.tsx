'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Cake,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  CircleDollarSign,
  Clock,
  Heart,
  Phone,
  Sparkles,
  X,
} from 'lucide-react';

import { shrinkImage } from '@/lib/shrink-image';
import { api, apiQueued } from '@/lib/api';
import { useOutbox, useReloadOnReconnect } from '@/components/SyncStatus';
import { useToast } from '@/components/Toast';
import { Skeleton } from '@/components/UI';
import { fmtDateTime, fmtTime, statusLabel } from '@/lib/format';
import { whatsappLink } from '@/lib/share-links';
import { loadSession } from '@/lib/auth';

interface Appt {
  id: string;
  startAt: string;
  endAt: string;
  status: string;
  priceFinal: number | null;
  currency: string | null;
  amountPaid: number | null;
  tipAmount: number | null;
  paymentMethod: string | null;
  paidAt: string | null;
  notes: string | null;
  resultPhoto: string | null;
  client: {
    id: string;
    fullName: string;
    phoneE164: string;
    loyaltyPoints: number;
    birthday: string | null;
  };
  service?: { name: string } | null;
}

const STATUS_CHIP: Record<string, string> = {
  PENDING: 'chip-warning',
  CONFIRMED: 'chip-primary',
  COMPLETED: 'chip-success',
  CANCELLED: 'chip',
  NO_SHOW: 'chip',
};

/** La cita cae a menos de una semana de su cumpleanos. */
function birthdaySoon(birthday: string | null, startAt: string): boolean {
  if (!birthday) return false;
  const [, m, d] = birthday.split('-').map(Number);
  const at = new Date(startAt);
  return [at.getFullYear() - 1, at.getFullYear(), at.getFullYear() + 1].some((y) => {
    const diff = (new Date(y, m - 1, d).getTime() - at.getTime()) / 86_400_000;
    return Math.abs(diff) <= 7;
  });
}

export default function AppointmentDetail() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<Appt | null>(null);
  const [pay, setPay] = useState({
    amountPaid: '',
    tipAmount: '',
    currency: 'CUP' as 'CUP' | 'MLC' | 'USD',
    paymentMethod: 'CASH',
  });
  const [error, setError] = useState<string | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [waitlist, setWaitlist] = useState<
    Array<{ id: number; note: string; client: { fullName: string; phoneE164: string } }>
  >([]);

  async function uploadPhoto(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append('image', await shrinkImage(file, 2000));
    try {
      setData(await api<Appt>(`/appointments/${params.id}/photo`, { method: 'POST', body: fd }));
      toast.success('Foto guardada: la clienta la verá en su diario');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo subir la foto');
    } finally {
      setUploading(false);
      if (photoRef.current) photoRef.current.value = '';
    }
  }

  async function removePhoto() {
    try {
      setData(await api<Appt>(`/appointments/${params.id}/photo`, { method: 'DELETE' }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo quitar la foto');
    }
  }

  async function load() {
    const found = await api<Appt>(`/appointments/${params.id}`);
    setData(found);
    // Cita cancelada: a quien de la lista de espera se le puede ofrecer el hueco.
    if (found.status === 'CANCELLED') {
      api<typeof waitlist>('/waitlist').then(setWaitlist).catch(() => undefined);
    }
    setPay({
      amountPaid: found.amountPaid?.toString() ?? found.priceFinal?.toString() ?? '',
      tipAmount: found.tipAmount?.toString() ?? '',
      currency: (found.currency as 'CUP' | 'MLC' | 'USD') ?? 'CUP',
      paymentMethod: found.paymentMethod ?? 'CASH',
    });
  }
  useEffect(() => {
    load().catch(() => {});
  }, [params.id]);
  useReloadOnReconnect(() => {
    load().catch(() => {});
  });
  const unsent = useOutbox(`appointment:${params.id}`);
  const QUEUED_MSG = 'Sin conexión: quedó guardado en el teléfono y se enviará solo.';

  async function setStatus(status: string) {
    try {
      const res = await apiQueued(`/appointments/${params.id}/status`, {
        method: 'PATCH',
        json: { status },
        label: `${statusLabel(status)} · cita de ${data?.client.fullName ?? ''}`,
        ref: `appointment:${params.id}`,
      });
      if (res.queued) {
        toast.show(QUEUED_MSG);
        return;
      }
      toast.success('Estado actualizado');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error');
    }
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const json = {
      amountPaid: Number(pay.amountPaid),
      tipAmount: pay.tipAmount ? Number(pay.tipAmount) : undefined,
      currency: pay.currency,
      paymentMethod: pay.paymentMethod,
    };
    try {
      if (data?.paidAt) {
        // Corregir un pago ya registrado exige conexion: sin senal solo se agregan pagos.
        await api(`/appointments/${params.id}/payment`, { method: 'PATCH', json });
      } else {
        const res = await apiQueued(`/appointments/${params.id}/payment`, {
          method: 'PATCH',
          json,
          // Si se envia mas tarde: conserva la hora real del cobro y no pisa otro pago.
          offlineJson: { ...json, ifUnpaid: true, paidAt: new Date().toISOString() },
          label: `Pago ${json.amountPaid} ${json.currency} · ${data?.client.fullName ?? ''}`,
          ref: `appointment:${params.id}`,
        });
        if (res.queued) {
          toast.show(QUEUED_MSG);
          return;
        }
      }
      toast.success('Pago registrado');
      router.push('/caja');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      setError(msg);
      toast.error(msg);
    }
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

  return (
    <div className="space-y-6">
      <Link href="/agenda" className="inline-flex items-center gap-1 text-sm text-fg-soft hover:text-fg">
        <ChevronLeft size={16} /> Volver a la agenda
      </Link>

      <header>
        <span className={STATUS_CHIP[data.status] ?? 'chip'}>{statusLabel(data.status)}</span>
        {unsent.some((i) => i.status === 'pending') && (
          <span className="chip-warning ml-2">Pendiente de enviar</span>
        )}
        <h1 className="mt-3 font-display text-3xl font-bold tracking-tight">
          <Link href={`/clientas/${data.client.id}`} className="hover:text-primary">
            {data.client.fullName}
          </Link>
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-soft">
          <span className="inline-flex items-center gap-1.5">
            <Calendar size={14} />
            {fmtDateTime(data.startAt)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock size={14} />
            {fmtTime(data.endAt)}
          </span>
          {data.service && (
            <span className="inline-flex items-center gap-1.5">
              <Sparkles size={14} /> {data.service.name}
            </span>
          )}
        </div>
        <p className="mt-2 inline-flex items-center gap-2 text-sm">
          <Phone size={14} className="text-fg-muted" />
          <a href={`tel:${data.client.phoneE164}`} className="text-primary">
            {data.client.phoneE164}
          </a>
          <span className="chip ml-2">
            <Heart size={12} /> {data.client.loyaltyPoints} pts
          </span>
          {birthdaySoon(data.client.birthday, data.startAt) && (
            <span className="chip-warning">
              <Cake size={12} /> Cumple esta semana
            </span>
          )}
        </p>
      </header>

      <section className="card">
        <h2 className="font-semibold">Estado de la cita</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-ghost text-sm" onClick={() => setStatus('CONFIRMED')}>
            <Check size={14} /> Confirmar
          </button>
          <button className="btn-ghost text-sm" onClick={() => setStatus('CANCELLED')}>
            <X size={14} /> Cancelar
          </button>
          <button className="btn-ghost text-sm" onClick={() => setStatus('NO_SHOW')}>
            No vino
          </button>
        </div>
      </section>

      {data.status === 'CANCELLED' && waitlist.length > 0 && (
        <section className="card">
          <h2 className="font-semibold">Lista de espera: ofrece este hueco</h2>
          <p className="mt-1 text-sm text-fg-soft">
            Ya lo ven en su app. Escríbeles para que lo tomen antes.
          </p>
          <div className="mt-3 grid gap-2">
            {waitlist.map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{w.client.fullName}</p>
                  {w.note && <p className="truncate text-xs text-fg-muted">{w.note}</p>}
                </div>
                <a
                  className="btn-ghost shrink-0 text-xs"
                  target="_blank"
                  rel="noreferrer"
                  href={whatsappLink(
                    w.client.phoneE164,
                    `¡Hola ${w.client.fullName.split(' ')[0]}! Se liberó un hueco el ${fmtDateTime(data.startAt)} en ${loadSession()?.tenant.businessName ?? 'el salón'}. ¿Lo quieres?`,
                  )}
                >
                  WhatsApp
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <h2 className="flex items-center gap-2 font-semibold">
          <Camera size={16} className="text-primary" /> Foto del resultado
        </h2>
        <p className="mt-1 text-sm text-fg-soft">
          La clienta la verá en su diario de uñas dentro de tu app.
        </p>
        {data.resultPhoto && (
          <img
            src={`/files/${data.resultPhoto}`}
            alt="Resultado de la cita"
            className="mt-3 aspect-square w-40 rounded-2xl object-cover"
          />
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={photoRef}
            id="resultPhoto"
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => uploadPhoto(e.target.files?.[0])}
          />
          <button
            type="button"
            className="btn-ghost text-sm"
            disabled={uploading}
            onClick={() => photoRef.current?.click()}
          >
            {uploading ? 'Subiendo...' : data.resultPhoto ? 'Cambiar foto' : 'Subir foto'}
          </button>
          {data.resultPhoto && (
            <button type="button" className="btn-ghost text-sm" onClick={removePhoto}>
              Quitar
            </button>
          )}
        </div>
      </section>

      <section className="card overflow-hidden p-0">
        <div className="bg-gradient-to-br from-primary-soft to-accent-soft p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <CircleDollarSign size={18} className="text-primary" />
            {data.paidAt ? 'Pago registrado' : 'Registrar pago'}
          </h2>
          {data.paidAt && (
            <p className="mt-1 text-sm text-fg-soft">
              {data.amountPaid} {data.currency}
              {data.tipAmount ? ` (+ ${data.tipAmount} propina)` : ''} · {data.paymentMethod}
            </p>
          )}
        </div>
        <form onSubmit={submitPayment} className="grid gap-3 p-5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="amountPaid">
              Monto cobrado
            </label>
            <input
              id="amountPaid"
              className="input"
              type="number"
              min="0"
              step="0.01"
              required
              value={pay.amountPaid}
              onChange={(e) => setPay({ ...pay, amountPaid: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="tipAmount">
              Propina
            </label>
            <input
              id="tipAmount"
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={pay.tipAmount}
              onChange={(e) => setPay({ ...pay, tipAmount: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="currency">
              Moneda
            </label>
            <select
              id="currency"
              className="select"
              value={pay.currency}
              onChange={(e) => setPay({ ...pay, currency: e.target.value as never })}
            >
              <option value="CUP">CUP</option>
              <option value="MLC">MLC</option>
              <option value="USD">USD</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="paymentMethod">
              Método
            </label>
            <select
              id="paymentMethod"
              className="select"
              value={pay.paymentMethod}
              onChange={(e) => setPay({ ...pay, paymentMethod: e.target.value })}
            >
              <option value="CASH">Efectivo</option>
              <option value="TRANSFER">Transferencia</option>
              <option value="CARD">Tarjeta</option>
              <option value="MLC_CARD">MLC</option>
              <option value="ZELLE">Zelle</option>
              <option value="OTHER">Otro</option>
            </select>
          </div>
          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 sm:col-span-2 dark:text-red-300">
              {error}
            </p>
          )}
          <button className="btn-primary sm:col-span-2">
            {data.paidAt ? 'Actualizar pago' : 'Registrar pago + completar cita'}
          </button>
        </form>
      </section>
    </div>
  );
}
