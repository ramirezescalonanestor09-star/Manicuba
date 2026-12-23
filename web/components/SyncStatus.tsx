'use client';

import { AlertTriangle, CloudOff, CloudUpload } from 'lucide-react';
import { useEffect, useState, useRef } from 'react';

import { api, flushOutbox } from '@/lib/api';
import {
  NET_EVENT,
  OUTBOX_EVENT,
  SYNCED_EVENT,
  netState,
  outboxList,
  outboxRemove,
  type NetState,
  type OutboxItem,
} from '@/lib/offline-store';
import { useToast } from '@/components/Toast';

function ago(t: number): string {
  const min = Math.round((Date.now() - t) / 60_000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

/** Vuelve a cargar los datos de una pantalla cuando regresa la senal o se envian pendientes. */
export function useReloadOnReconnect(reload: () => void) {
  // Siempre la ultima version de `reload`: si no, recargaria la semana o las fechas que
  // habia al abrir la pantalla y no las que ella tiene ahora.
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => {
    const onSynced = () => latest.current();
    const onNet = () => {
      if (!netState().offline) latest.current();
    };
    window.addEventListener(NET_EVENT, onNet);
    window.addEventListener(SYNCED_EVENT, onSynced);
    return () => {
      window.removeEventListener(NET_EVENT, onNet);
      window.removeEventListener(SYNCED_EVENT, onSynced);
    };
  }, []);
}

/** Cambios de la bandeja de salida que pertenecen a `ref`, siempre al dia. */
export function useOutbox(ref?: string): OutboxItem[] {
  const [items, setItems] = useState<OutboxItem[]>([]);
  useEffect(() => {
    const read = () => setItems(outboxList().filter((i) => !ref || i.ref === ref));
    read();
    window.addEventListener(OUTBOX_EVENT, read);
    return () => window.removeEventListener(OUTBOX_EVENT, read);
  }, [ref]);
  return items;
}

/** Franja bajo la cabecera: sin conexion, pendientes de enviar y rechazados. */
export function SyncStatus() {
  const toast = useToast();
  const [net, setNet] = useState<NetState>({ offline: false, dataAt: null });
  const [sending, setSending] = useState(false);
  const items = useOutbox();

  useEffect(() => {
    const read = () => setNet({ ...netState() });
    read();
    window.addEventListener(NET_EVENT, read);

    // Al volver la senal (o al abrir la app) se comprueba la conexion con una
    // lectura ligera; si responde, lib/api envia sola la bandeja de salida.
    const probe = () => {
      api('/notifications/unread-count').catch(() => undefined);
    };
    window.addEventListener('online', probe);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && netState().offline) probe();
    };
    document.addEventListener('visibilitychange', onVisible);
    const retry = setInterval(() => {
      if (netState().offline) probe();
    }, 20_000);

    const onSynced = () => toast.success('Cambios pendientes enviados');
    window.addEventListener(SYNCED_EVENT, onSynced);

    if (outboxList().some((i) => i.status === 'pending')) void flushOutbox();

    return () => {
      window.removeEventListener(NET_EVENT, read);
      window.removeEventListener('online', probe);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(SYNCED_EVENT, onSynced);
      clearInterval(retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pending = items.filter((i) => i.status === 'pending');
  const failed = items.filter((i) => i.status === 'failed');
  if (!net.offline && pending.length === 0 && failed.length === 0) return null;

  async function sendNow() {
    setSending(true);
    try {
      const sent = await flushOutbox();
      if (sent === 0 && outboxList().some((i) => i.status === 'pending')) {
        toast.error('Todavia no hay conexion. Se enviara solo cuando vuelva.');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-2 px-4 pt-3 md:px-6" aria-live="polite">
      {net.offline && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
          <CloudOff size={18} className="shrink-0" />
          <p>
            <strong>Sin conexion.</strong>{' '}
            {net.dataAt
              ? `Estas viendo lo guardado en el telefono (actualizado ${ago(net.dataAt)}).`
              : 'Lo que registres se guardara y se enviara al volver la senal.'}
          </p>
        </div>
      )}

      {pending.length > 0 && (
        <div className="rounded-2xl border border-border bg-surface px-4 py-3 text-sm">
          <div className="flex items-center gap-3">
            <CloudUpload size={18} className="shrink-0 text-primary" />
            <p className="flex-1 font-semibold">
              {pending.length === 1
                ? '1 cambio pendiente de enviar'
                : `${pending.length} cambios pendientes de enviar`}
            </p>
            <button onClick={sendNow} disabled={sending} className="btn-ghost shrink-0 text-xs">
              {sending ? 'Enviando...' : 'Enviar ahora'}
            </button>
          </div>
          <ul className="mt-2 space-y-1 text-fg-soft">
            {pending.map((i) => (
              <li key={i.key} className="truncate">
                · {i.label}
              </li>
            ))}
          </ul>
        </div>
      )}

      {failed.map((i) => (
        <div
          key={i.key}
          className="flex items-start gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm"
        >
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600 dark:text-red-300" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">No se pudo guardar: {i.label}</p>
            <p className="text-fg-soft">
              {i.error}. Revisalo y, si hace falta, registralo de nuevo.
            </p>
          </div>
          <button onClick={() => outboxRemove(i.key)} className="btn-ghost shrink-0 text-xs">
            Descartar
          </button>
        </div>
      ))}
    </div>
  );
}
