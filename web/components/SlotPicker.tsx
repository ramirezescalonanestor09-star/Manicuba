'use client';

import { useEffect, useMemo, useState } from 'react';

import { publicApi } from '@/lib/api';
import { fmtDateTime, fmtTime } from '@/lib/format';

interface SlotsResponse {
  date: string;
  durationMin: number;
  hasSchedule: boolean;
  slots: string[];
}

const TZ = 'America/Havana';
/** Fecha (AAAA-MM-DD) en hora del salon. */
const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const dayLabel = (d: Date) =>
  new Intl.DateTimeFormat('es-CU', { timeZone: TZ, weekday: 'short', day: 'numeric' }).format(d);

/**
 * Elegir dia y hora entre las horas que el salon tiene libres. `value` es la hora elegida
 * (ISO) o ''. Si el salon no configuro horario, deja escribir la fecha a mano.
 */
export function SlotPicker({
  slug,
  serviceId,
  value,
  onChange,
  days = 14,
}: {
  slug: string;
  serviceId?: string | number | null;
  value: string;
  onChange: (iso: string, durationMin: number) => void;
  days?: number;
}) {
  const options = useMemo(
    () => Array.from({ length: days }, (_, i) => new Date(Date.now() + i * 86400000)),
    [days],
  );
  const [day, setDay] = useState<string>('');
  const [data, setData] = useState<SlotsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  // Si ya viene una hora elegida (por ejemplo un hueco ofrecido), se abre en su dia.
  useEffect(() => {
    if (value && !day && !Number.isNaN(new Date(value).getTime())) setDay(dayKey(new Date(value)));
  }, [value, day]);

  useEffect(() => {
    if (!day) return;
    let alive = true;
    setLoading(true);
    setFailed(false);
    const q = serviceId ? `&serviceId=${serviceId}` : '';
    publicApi<SlotsResponse>(`/public/tenants/${slug}/slots?date=${day}${q}`)
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [slug, day, serviceId]);

  const chosen = value ? new Date(value).getTime() : null;
  const manual = failed || (data && !data.hasSchedule);
  const chip = (on: boolean) =>
    'shrink-0 rounded-full border px-3 py-2 text-sm font-medium transition ' +
    (on ? 'border-primary bg-primary-soft text-primary' : 'border-border bg-surface text-fg-soft');

  return (
    <div className="min-w-0 max-w-full">
      <div className="flex gap-2 overflow-x-auto pb-2" role="radiogroup" aria-label="Día">
        {options.map((d) => {
          const key = dayKey(d);
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={day === key}
              onClick={() => {
                setData(null);
                setDay(key);
              }}
              className={chip(day === key) + ' capitalize'}
            >
              {dayLabel(d)}
            </button>
          );
        })}
      </div>

      {!day && <p className="mt-1 text-xs text-fg-muted">Toca un día para ver las horas libres.</p>}
      {day && loading && <p className="mt-2 text-sm text-fg-muted">Buscando horas libres...</p>}

      {day && !loading && manual && (
        <div className="mt-2">
          <p className="mb-2 text-xs text-fg-muted">
            Escribe la hora que prefieres; la manicuri te la confirma.
          </p>
          <input
            className="input"
            type="datetime-local"
            aria-label="Fecha y hora preferidas"
            onChange={(e) => {
              const t = new Date(e.target.value);
              if (!Number.isNaN(t.getTime())) onChange(t.toISOString(), data?.durationMin ?? 60);
            }}
          />
        </div>
      )}

      {day && !loading && data && data.hasSchedule && (
        data.slots.length === 0 ? (
          <p className="mt-2 text-sm text-fg-soft">Ese día no quedan horas libres. Prueba con otro.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Hora">
            {data.slots.map((s) => {
              const on = chosen === new Date(s).getTime();
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onChange(on ? '' : s, data.durationMin)}
                  className={chip(on)}
                >
                  {fmtTime(s)}
                </button>
              );
            })}
          </div>
        )
      )}

      {value && (
        <p className="mt-3 text-sm font-medium text-primary">Elegiste: {fmtDateTime(value)}</p>
      )}
    </div>
  );
}
