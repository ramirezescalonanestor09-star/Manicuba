'use client';

/**
 * Cliente WebSocket nativo para Django Channels.
 *
 * Protocolo de mensajes (JSON):
 *   → { type: 'send-message', threadId?, body }
 *   ← { type: 'new-message', message }
 *   → { type: 'join-thread', threadId }
 */

import { apiFor, currentSalon } from './hosts';

type EventHandler = (payload: any) => void;

export interface ChatSocket {
  send(data: unknown): void;
  on(event: string, handler: EventHandler): void;
  close(): void;
  readonly connected: boolean;
}

export function connectSocket(opts: {
  token?: string;
  publicToken?: string;
}): ChatSocket {
  const wsUrl = apiFor(currentSalon()).replace(/^http/, 'ws') + '/ws/chat/';
  const qs = new URLSearchParams();
  if (opts.token) qs.set('token', opts.token);
  if (opts.publicToken) qs.set('publicToken', opts.publicToken);

  const ws = new WebSocket(`${wsUrl}?${qs.toString()}`);
  const handlers = new Map<string, EventHandler[]>();

  ws.addEventListener('message', (ev) => {
    try {
      const payload = JSON.parse(ev.data as string) as { type: string; [k: string]: unknown };
      const fns = handlers.get(payload.type);
      fns?.forEach((fn) => fn(payload));
    } catch {
      /* ignore non-json frames */
    }
  });

  return {
    get connected() {
      return ws.readyState === WebSocket.OPEN;
    },
    send(data: unknown) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
      } else {
        ws.addEventListener('open', () => ws.send(JSON.stringify(data)), { once: true });
      }
    },
    on(event, handler) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
    },
    close() {
      ws.close();
    },
  };
}
