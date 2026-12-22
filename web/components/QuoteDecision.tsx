'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { ApiError, publicApi } from '@/lib/api';
import { SlotPicker } from '@/components/SlotPicker';

/**
 * Aceptar o rechazar la cotizacion. Si la clienta no habia pedido hora, o la que pidio ya
 * no esta libre, elige otra aqui mismo antes de confirmar; nunca se le agenda una hora
 * que ella no escogio.
 */
export function QuoteDecision({
  token,
  slug,
  serviceId,
}: {
  token: string;
  slug: string;
  serviceId?: number | string | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null); // mensaje que pide elegir hora
  const [slot, setSlot] = useState('');

  async function decide(body: Record<string, unknown>) {
    setLoading(true);
    setError(null);
    try {
      await publicApi(`/public/requests/${token}/decision`, { method: 'POST', json: body });
      router.refresh();
    } catch (err) {
      const code = err instanceof ApiError ? codeOf(err) : null;
      if (code === 'needs_slot' || code === 'slot_taken') {
        setSlot('');
        setPicking(err instanceof Error ? err.message : 'Elige el dia y la hora de tu cita.');
      } else {
        setError(err instanceof Error ? err.message : 'No se pudo enviar. Intentalo de nuevo.');
      }
    } finally {
      setLoading(false);
    }
  }

  if (picking) {
    return (
      <div className="mt-4">
        <p className="text-sm font-semibold">{picking}</p>
        <div className="mt-3">
          <SlotPicker slug={slug} serviceId={serviceId} value={slot} onChange={(iso) => setSlot(iso)} />
        </div>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={loading || !slot}
            onClick={() => decide({ decision: 'ACCEPT', slot })}
          >
            Reservar esa hora
          </button>
          <button
            type="button"
            className="btn-ghost"
            disabled={loading}
            onClick={() => decide({ decision: 'ACCEPT', coordinate: true })}
          >
            Aceptar y cuadrar la hora con la manicuri
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-4 flex flex-col gap-2 sm:flex-row">
      <button
        type="button"
        className="btn-primary flex-1"
        disabled={loading}
        onClick={() => decide({ decision: 'ACCEPT' })}
      >
        Aceptar y reservar
      </button>
      <button
        type="button"
        className="btn-ghost flex-1"
        disabled={loading}
        onClick={() => decide({ decision: 'REJECT' })}
      >
        Rechazar
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

function codeOf(err: ApiError): string | null {
  try {
    return JSON.parse(String(err.details)).code ?? null;
  } catch {
    return null;
  }
}
