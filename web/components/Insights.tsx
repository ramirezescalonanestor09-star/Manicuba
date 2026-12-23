'use client';

import { useEffect, useState } from 'react';

import { api } from '@/lib/api';

interface Data {
  days: number;
  requests: number;
  accepted: number;
  acceptRate: number | null;
  completed: number;
  noShow: number;
  cancelled: number;
  noShowRate: number | null;
  clients: number;
  returning: number;
  topServices: Array<{ name: string; currency: string | null; count: number; income: number }>;
  byWeekday: number[]; // 0 = domingo
}

const DAY = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** Como va el negocio en los ultimos 30 dias: de donde sale el dinero y que se pierde. */
export function Insights() {
  const [d, setD] = useState<Data | null>(null);
  useEffect(() => {
    api<Data>('/cash/insights?days=30').then(setD).catch(() => {});
  }, []);
  if (!d || (d.requests === 0 && d.completed === 0)) return null;

  const maxDay = Math.max(1, ...d.byWeekday);
  const maxIncome = Math.max(1, ...d.topServices.map((s) => s.income));
  const tiles: Array<[string, string, string]> = [
    ['Solicitudes', String(d.requests), d.acceptRate != null ? `${d.acceptRate}% de las respondidas acepta` : 'aún sin respuestas'],
    ['Citas hechas', String(d.completed), `${d.clients} clientas, ${d.returning} repitieron`],
    ['No vinieron', String(d.noShow), d.noShowRate != null ? `${d.noShowRate}% de las citas` : ''],
    ['Canceladas', String(d.cancelled), ''],
  ];

  return (
    <section className="card space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Cómo va tu negocio</h2>
        <p className="text-sm text-fg-soft">Últimos {d.days} días.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([label, value, note]) => (
          <div key={label} className="rounded-2xl bg-surface-2 p-3">
            <p className="text-xs text-fg-muted">{label}</p>
            <p className="text-2xl font-bold">{value}</p>
            {note && <p className="mt-0.5 text-xs text-fg-soft">{note}</p>}
          </div>
        ))}
      </div>

      {d.topServices.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Lo que más te deja</h3>
          <ul className="mt-2 space-y-2">
            {d.topServices.map((s) => (
              <li key={s.name + s.currency}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate">{s.name}</span>
                  <span className="shrink-0 font-semibold">
                    {s.income.toLocaleString('es')} {s.currency} · {s.count} {s.count === 1 ? 'cita' : 'citas'}
                  </span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-surface-2">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(4, (100 * s.income) / maxIncome)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {d.completed > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Tus días más llenos</h3>
          <div className="mt-2 grid grid-cols-7 items-end gap-2" style={{ height: 96 }}>
            {ORDER.map((i) => (
              <div key={i} className="flex h-full flex-col items-center justify-end gap-1">
                <span className="text-xs text-fg-soft">{d.byWeekday[i] || ''}</span>
                <div
                  className="w-full rounded-t-md bg-primary"
                  style={{ height: `${(64 * d.byWeekday[i]) / maxDay}px`, minHeight: d.byWeekday[i] ? 4 : 0 }}
                />
                <span className="text-[11px] text-fg-muted">{DAY[i]}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
