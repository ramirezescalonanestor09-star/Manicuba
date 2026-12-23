'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Trash2 } from 'lucide-react';

import { api } from '@/lib/api';
import { useToast } from '@/components/Toast';
import { fmtDate } from '@/lib/format';

interface Win {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}
interface Exc {
  id: number;
  date: string;
  startTime: string | null;
  endTime: string | null;
  type: 'BLOCKED' | 'EXTRA';
  reason: string;
}

// Semana empezando en lunes; el servidor usa 0 = domingo.
const DAYS = [
  [1, 'Lunes'], [2, 'Martes'], [3, 'Miercoles'], [4, 'Jueves'], [5, 'Viernes'], [6, 'Sabado'], [0, 'Domingo'],
] as const;

/** Horario semanal y dias libres: de aqui salen las horas que ven las clientas. */
export default function HorarioPage() {
  const toast = useToast();
  const [wins, setWins] = useState<Win[] | null>(null);
  const [excs, setExcs] = useState<Exc[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [off, setOff] = useState({ date: '', reason: '' });

  async function load() {
    try {
      const [w, e] = await Promise.all([
        api<Win[]>('/availability/windows'),
        api<Exc[]>('/availability/exceptions'),
      ]);
      setWins(w.map(({ dayOfWeek, startTime, endTime }) => ({ dayOfWeek, startTime, endTime })));
      const today = new Date().toISOString().slice(0, 10);
      setExcs(e.filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el horario');
    }
  }
  useEffect(() => {
    load();
  }, []);

  if (error) return <p className="text-red-600">{error}</p>;
  if (!wins) return <p className="text-fg-muted">Cargando...</p>;

  const ofDay = (d: number) => wins.filter((w) => w.dayOfWeek === d).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const setDay = (d: number, list: Win[]) => setWins([...wins.filter((w) => w.dayOfWeek !== d), ...list]);

  async function save() {
    if (!wins) return;
    const bad = wins.find((w) => w.endTime <= w.startTime);
    if (bad) {
      toast.error('Revisa las horas: el cierre debe ser despues de la apertura.');
      return;
    }
    setSaving(true);
    try {
      await api('/availability/windows/replace', { method: 'PUT', json: wins });
      toast.success('Horario guardado');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  }

  async function addOff(e: React.FormEvent) {
    e.preventDefault();
    if (!off.date) return;
    try {
      await api('/availability/exceptions', {
        method: 'POST',
        json: { date: off.date, type: 'BLOCKED', reason: off.reason },
      });
      setOff({ date: '', reason: '' });
      toast.success('Dia cerrado: tus clientas no veran horas ese dia');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar');
    }
  }

  async function removeOff(id: number) {
    await api(`/availability/exceptions/${id}`, { method: 'DELETE' }).catch(() => {});
    load();
  }

  return (
    <div className="space-y-4">
      <Link href="/agenda" className="inline-flex items-center gap-1 text-sm text-fg-soft">
        <ChevronLeft size={16} /> Agenda
      </Link>
      <h1 className="text-2xl font-bold text-primary">Mi horario</h1>
      <p className="text-sm text-fg-soft">
        Tus clientas solo pueden elegir horas dentro de este horario. Si haces una pausa al
        mediodia, agrega un segundo tramo.
      </p>

      <section className="card divide-y divide-border">
        {DAYS.map(([d, name]) => {
          const list = ofDay(d);
          return (
            <div key={d} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-3 font-medium">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[rgb(var(--primary))]"
                    checked={list.length > 0}
                    onChange={(e) =>
                      setDay(d, e.target.checked ? [{ dayOfWeek: d, startTime: '09:00', endTime: '18:00' }] : [])
                    }
                  />
                  {name}
                </label>
                {list.length === 0 && <span className="text-sm text-fg-muted">Cerrado</span>}
                {list.length === 1 && (
                  <button
                    type="button"
                    className="text-sm text-primary"
                    onClick={() =>
                      setDay(d, [
                        { ...list[0], endTime: '12:00' },
                        { dayOfWeek: d, startTime: '13:00', endTime: list[0].endTime > '13:00' ? list[0].endTime : '18:00' },
                      ])
                    }
                  >
                    + Pausa
                  </button>
                )}
              </div>
              {list.map((w, i) => (
                <div key={i} className="mt-2 flex items-center gap-2">
                  <input
                    type="time"
                    className="input"
                    aria-label={`${name}: abre`}
                    value={w.startTime}
                    onChange={(e) => setDay(d, list.map((x, j) => (j === i ? { ...x, startTime: e.target.value } : x)))}
                  />
                  <span className="text-fg-muted">a</span>
                  <input
                    type="time"
                    className="input"
                    aria-label={`${name}: cierra`}
                    value={w.endTime}
                    onChange={(e) => setDay(d, list.map((x, j) => (j === i ? { ...x, endTime: e.target.value } : x)))}
                  />
                  {list.length > 1 && (
                    <button
                      type="button"
                      className="btn-icon shrink-0"
                      aria-label="Quitar tramo"
                      onClick={() => setDay(d, list.filter((_, j) => j !== i))}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </section>
      <button className="btn-primary" onClick={save} disabled={saving}>
        {saving ? 'Guardando...' : 'Guardar horario'}
      </button>

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">Dias que no trabajas</h2>
        <p className="text-sm text-fg-soft">Vacaciones, un feriado, un turno medico. Ese dia no se ofrecen horas.</p>
        <form onSubmit={addOff} className="grid gap-2 sm:grid-cols-[auto_1fr_auto]">
          <input
            type="date"
            className="input"
            aria-label="Dia"
            required
            min={new Date().toISOString().slice(0, 10)}
            value={off.date}
            onChange={(e) => setOff({ ...off, date: e.target.value })}
          />
          <input
            className="input"
            placeholder="Motivo (solo lo ves tu)"
            aria-label="Motivo"
            maxLength={200}
            value={off.reason}
            onChange={(e) => setOff({ ...off, reason: e.target.value })}
          />
          <button className="btn-ghost">Cerrar ese dia</button>
        </form>
        {excs.filter((x) => x.type === 'BLOCKED').map((x) => (
          <div key={x.id} className="flex items-center justify-between gap-2 text-sm">
            <span>
              <strong>{fmtDate(x.date + 'T12:00:00')}</strong>
              {x.startTime ? ` · ${x.startTime}–${x.endTime}` : ''}
              {x.reason ? ` · ${x.reason}` : ''}
            </span>
            <button className="text-red-600" onClick={() => removeOff(x.id)}>
              Quitar
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
