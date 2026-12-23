'use client';

import { Bell, Check, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import {
  Notifications,
  openNotificationsStream,
  type Notification,
} from '@/lib/notifications';

const POLL_MS = 30_000;

const TYPE_ICON: Record<string, string> = {
  NEW_REQUEST: '📷',
  NEW_MESSAGE: '💬',
  QUOTE_ACCEPTED: '✅',
  QUOTE_REJECTED: '🛑',
  PAYMENT_RECORDED: '💰',
  UPCOMING_REMINDER_OPERATOR: '⏰',
  QUOTE_RECEIVED: '💅',
  APPOINTMENT_CONFIRMED: '📅',
  APPOINTMENT_CANCELLED: '❌',
  APPOINTMENT_RESCHEDULED: '🔁',
  UPCOMING_REMINDER_CLIENT: '⏰',
};

const GROUP_LABEL: Record<string, string> = {
  NEW_REQUEST: 'solicitudes nuevas',
  NEW_MESSAGE: 'mensajes nuevos',
  QUOTE_ACCEPTED: 'cotizaciones aceptadas',
  QUOTE_REJECTED: 'cotizaciones rechazadas',
  PAYMENT_RECORDED: 'cobros registrados',
  UPCOMING_REMINDER_OPERATOR: 'citas próximas',
};
const GROUP_LINK: Record<string, string> = {
  NEW_REQUEST: '/solicitudes',
  NEW_MESSAGE: '/solicitudes',
  QUOTE_ACCEPTED: '/solicitudes',
  QUOTE_REJECTED: '/solicitudes',
  PAYMENT_RECORDED: '/caja',
  UPCOMING_REMINDER_OPERATOR: '/agenda',
};

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return `hace ${d} d`;
}

export function NotificationBell() {
  const [items, setItems] = useState<Notification[]>([]);
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  async function refresh() {
    try {
      const [list, c] = await Promise.all([Notifications.list(), Notifications.unreadCount()]);
      setItems(list);
      setCount(c.count);
    } catch {
      /* ignore (401 lo maneja api.ts) */
    }
  }

  useEffect(() => {
    refresh();
    const poll = setInterval(() => {
      if (!document.hidden) refresh();
    }, POLL_MS);
    const closeStream = openNotificationsStream((n) => {
      setItems((curr) => (curr.find((x) => x.id === n.id) ? curr : [n, ...curr]));
      setCount((c) => c + 1);
      // Toast nativo del SO si la pestana no esta activa.
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(n.title, { body: n.body, tag: `n-${n.id}` });
        } catch {
          /* ignore */
        }
      }
    });
    closeRef.current = closeStream;
    return () => {
      clearInterval(poll);
      closeStream();
    };
  }, []);

  // Globo con el numero de pendientes sobre el icono de la app instalada.
  useEffect(() => {
    const nav = navigator as Navigator & {
      setAppBadge?: (n?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (!nav.setAppBadge || !nav.clearAppBadge) return;
    (count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge()).catch(() => undefined);
  }, [count]);

  useEffect(() => {
    if (!open) return;
    function onClick(ev: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(ev.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  // Tres o mas avisos sin leer del mismo tipo se muestran como uno solo.
  const unreadByType = new Map<string, Notification[]>();
  for (const n of items) {
    if (!n.readAt) unreadByType.set(n.eventType, [...(unreadByType.get(n.eventType) ?? []), n]);
  }
  const groups = [...unreadByType.entries()]
    .filter(([, list]) => list.length >= 3)
    .map(([type, list]) => ({ type, items: list, link: GROUP_LINK[type] ?? list[0].link ?? '#' }));
  const grouped = new Set(groups.flatMap((g) => g.items.map((n) => n.id)));
  const singles = items.filter((n) => !grouped.has(n.id));

  async function markOne(n: Notification) {
    if (n.readAt) return;
    setItems((curr) => curr.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
    setCount((c) => Math.max(0, c - 1));
    try {
      await Notifications.markRead(n.id);
    } catch {
      /* ignore */
    }
  }
  async function markAll() {
    setItems((curr) => curr.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })));
    setCount(0);
    try {
      await Notifications.markAllRead();
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="btn-icon relative"
        aria-label="Notificaciones"
      >
        <Bell size={18} />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-white shadow">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div
          className="animate-fade-up fixed inset-x-3 top-16 z-40 overflow-hidden rounded-3xl border border-border bg-surface shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[340px]"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="font-semibold">Notificaciones</p>
            {count > 0 && (
              <button onClick={markAll} className="text-xs text-primary hover:underline">
                <CheckCheck size={14} className="mr-1 inline" />
                Marcar todas
              </button>
            )}
          </div>
          <div className="max-h-[70vh] overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-fg-muted">
                Sin notificaciones por ahora.
              </p>
            ) : (
              groups.map((g) => (
                <Link
                  key={`g-${g.type}`}
                  href={g.link}
                  onClick={() => {
                    setOpen(false);
                    g.items.forEach(markOne);
                  }}
                  className="flex gap-3 border-b border-border bg-primary-soft/40 px-4 py-3 transition hover:bg-surface-2"
                >
                  <span className="text-xl leading-none">{TYPE_ICON[g.type] ?? '🔔'}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      {g.items.length} {GROUP_LABEL[g.type] ?? 'avisos nuevos'}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-fg-soft">
                      {g.items.slice(0, 3).map((n) => n.body || n.title).join(' · ')}
                    </p>
                    <p className="mt-1 text-[11px] text-fg-muted">{relativeTime(g.items[0].createdAt)}</p>
                  </div>
                  <span className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full bg-primary" />
                </Link>
              ))
            )}
            {items.length > 0 && (
              singles.map((n) => (
                <Link
                  key={n.id}
                  href={n.link || '#'}
                  onClick={() => {
                    setOpen(false);
                    markOne(n);
                  }}
                  className={
                    'flex gap-3 border-b border-border px-4 py-3 transition hover:bg-surface-2 ' +
                    (n.readAt ? 'opacity-70' : '')
                  }
                >
                  <span className="text-xl leading-none">
                    {TYPE_ICON[n.eventType] ?? '🔔'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{n.title}</p>
                    {n.body && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-fg-soft">{n.body}</p>
                    )}
                    <p className="mt-1 text-[11px] text-fg-muted">{relativeTime(n.createdAt)}</p>
                  </div>
                  {!n.readAt && (
                    <span className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full bg-primary" />
                  )}
                </Link>
              ))
            )}
          </div>
          <div className="border-t border-border px-4 py-2 text-right">
            <Link
              href="/ajustes#notificaciones"
              className="text-xs text-primary hover:underline"
              onClick={() => setOpen(false)}
            >
              Preferencias
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** Pedir permiso de Notification + suscribir push (idempotente). */
export function usePushPermissionBanner(): {
  visible: boolean;
  enable: () => Promise<void>;
  dismiss: () => void;
} {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (localStorage.getItem('manicuba.push.dismissed') === '1') return;
    if (Notification.permission === 'default') setVisible(true);
  }, []);
  async function enable() {
    const mod = await import('@/lib/notifications');
    await mod.ensurePushSubscribed();
    setVisible(false);
  }
  function dismiss() {
    localStorage.setItem('manicuba.push.dismissed', '1');
    setVisible(false);
  }
  return { visible, enable, dismiss };
}
