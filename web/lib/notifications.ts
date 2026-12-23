'use client';

import { api } from './api';
import { apiFor, currentSalon } from './hosts';
import { loadSession } from './auth';

export type NotificationEventType =
  | 'NEW_REQUEST'
  | 'NEW_MESSAGE'
  | 'QUOTE_ACCEPTED'
  | 'QUOTE_REJECTED'
  | 'PAYMENT_RECORDED'
  | 'UPCOMING_REMINDER_OPERATOR'
  | 'QUOTE_RECEIVED'
  | 'APPOINTMENT_CONFIRMED'
  | 'APPOINTMENT_CANCELLED'
  | 'APPOINTMENT_RESCHEDULED'
  | 'UPCOMING_REMINDER_CLIENT';

export interface Notification {
  id: number;
  eventType: NotificationEventType;
  title: string;
  body: string;
  link: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export const Notifications = {
  list: (unreadOnly = false) =>
    api<Notification[]>(`/notifications${unreadOnly ? '?unread=1' : ''}`),
  unreadCount: () => api<{ count: number }>('/notifications/unread-count'),
  markRead: (id: number) => api<Notification>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => api('/notifications/mark-all-read', { method: 'POST' }),
  publicKey: () => api<{ publicKey: string | null }>('/notifications/push/public-key'),
  subscribePush: (sub: { endpoint: string; p256dh: string; auth: string; userAgent?: string }) =>
    api('/notifications/push/subscribe', { method: 'POST', json: sub }),
  unsubscribePush: (endpoint: string) =>
    api('/notifications/push/subscribe', { method: 'DELETE', json: { endpoint } }),
  getPreferences: () =>
    api<
      Array<{ id: number | null; eventType: string; channels: string[]; enabled: boolean }>
    >('/notifications/preferences'),
  updatePreference: (eventType: string, channels: string[], enabled: boolean) =>
    api('/notifications/preferences', {
      method: 'PATCH',
      json: { eventType, channels, enabled },
    }),
};

/** WebSocket al endpoint `/ws/notifications/` autenticado por JWT. */
export function openNotificationsStream(onEvent: (n: Notification) => void): () => void {
  const session = loadSession();
  if (!session) return () => {};
  const wsUrl = apiFor(currentSalon()).replace(/^http/, 'ws') + '/ws/notifications/';
  const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(session.accessToken)}`);
  ws.addEventListener('message', (ev) => {
    try {
      const parsed = JSON.parse(ev.data as string) as { type: string; payload: Notification };
      if (parsed.type === 'notification') onEvent(parsed.payload);
    } catch {
      /* ignore non-json */
    }
  });
  return () => {
    try {
      ws.close();
    } catch {
      /* ignore */
    }
  };
}

/** Convierte una base64url (VAPID public key) a Uint8Array para el browser. */
function urlB64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

/** Intenta suscribir el navegador a Web Push. Idempotente. */
export async function ensurePushSubscribed(): Promise<
  | { ok: true; status: 'subscribed' | 'already' }
  | { ok: false; reason: 'unsupported' | 'denied' | 'no-key' | 'error'; detail?: string }
> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'unsupported' };
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, reason: 'denied' };

  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) {
    const raw = existing.toJSON() as unknown as {
      endpoint: string;
      keys: { p256dh: string; auth: string };
    };
    await Notifications.subscribePush({
      endpoint: raw.endpoint,
      p256dh: raw.keys.p256dh,
      auth: raw.keys.auth,
      userAgent: navigator.userAgent,
    });
    return { ok: true, status: 'already' };
  }

  const { publicKey } = await Notifications.publicKey();
  if (!publicKey) return { ok: false, reason: 'no-key' };

  try {
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlB64ToUint8Array(publicKey).buffer as ArrayBuffer,
    });
    const raw = sub.toJSON() as unknown as {
      endpoint: string;
      keys: { p256dh: string; auth: string };
    };
    await Notifications.subscribePush({
      endpoint: raw.endpoint,
      p256dh: raw.keys.p256dh,
      auth: raw.keys.auth,
      userAgent: navigator.userAgent,
    });
    return { ok: true, status: 'subscribed' };
  } catch (err) {
    return { ok: false, reason: 'error', detail: err instanceof Error ? err.message : String(err) };
  }
}

export async function unsubscribePush(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await Notifications.unsubscribePush(endpoint);
}
