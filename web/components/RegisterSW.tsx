'use client';

import { RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const BUILD = process.env.NEXT_PUBLIC_BUILD_ID || 'dev';

/** Registra el service worker y avisa cuando hay una version nueva lista. */
export function RegisterSW() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [updating, setUpdating] = useState(false);
  const accepted = useRef(false);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      process.env.NODE_ENV !== 'production'
    ) {
      return;
    }
    const sw = navigator.serviceWorker;
    let cancelled = false;

    function watch(reg: ServiceWorkerRegistration) {
      const offer = (worker: ServiceWorker | null) => {
        // Sin controlador es la primera instalacion: no hay nada que "actualizar".
        if (worker && sw.controller && !cancelled) setWaiting(worker);
      };
      const track = (worker: ServiceWorker | null) => {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') offer(worker);
        });
      };
      if (reg.waiting) offer(reg.waiting);
      track(reg.installing);
      reg.addEventListener('updatefound', () => track(reg.installing));
    }

    function register(version: string) {
      sw.register(`/sw.js?v=${encodeURIComponent(version)}`)
        .then(watch)
        .catch(() => undefined);
    }
    register(BUILD);

    // La app instalada puede pasar dias abierta: al volver a ella, pregunta al
    // servidor si ya hay otra version desplegada.
    async function checkVersion() {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/version', { cache: 'no-store' });
        if (!res.ok) return;
        const { build } = (await res.json()) as { build?: string };
        if (build && build !== BUILD) register(build);
      } catch {
        /* sin senal: se intentara la proxima vez */
      }
    }
    document.addEventListener('visibilitychange', checkVersion);

    function onControllerChange() {
      if (accepted.current) window.location.reload();
    }
    sw.addEventListener('controllerchange', onControllerChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', checkVersion);
      sw.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  if (!waiting) return null;

  function update() {
    if (!waiting) return;
    accepted.current = true;
    setUpdating(true);
    waiting.postMessage({ type: 'SKIP_WAITING' });
    // Si el navegador no avisa del cambio de controlador, recarga igual.
    setTimeout(() => window.location.reload(), 4000);
  }

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-md rounded-3xl border border-border bg-surface p-4 shadow-xl md:bottom-6"
    >
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
          <RefreshCw size={18} className={updating ? 'animate-spin' : ''} />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">Hay una versión nueva</p>
          <p className="text-fg-soft">Actualiza para tener las últimas mejoras.</p>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        {!updating && (
          <button onClick={() => setWaiting(null)} className="btn-ghost text-sm">
            Luego
          </button>
        )}
        <button onClick={update} disabled={updating} className="btn-primary text-sm">
          {updating ? 'Actualizando...' : 'Actualizar'}
        </button>
      </div>
    </div>
  );
}
