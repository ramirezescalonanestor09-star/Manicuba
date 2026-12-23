'use client';

import { useEffect } from 'react';

import { loadSession, saveSession } from '@/lib/auth';
import { apiFor, currentSalon, readEntryPayload } from '@/lib/hosts';

type Incoming = Parameters<typeof saveSession>[0];

/**
 * Llegada a la direccion del propio salon con la sesion recien abierta en otra.
 *
 * El enlace lo puede fabricar cualquiera, asi que la sesion solo se instala si es de este
 * salon, el servidor la reconoce y no pisa a otra usuaria que ya estaba dentro.
 */
export default function EntrarPage() {
  useEffect(() => {
    (async () => {
      const s = readEntryPayload(window.location.hash) as Incoming | null;
      // Fuera de la barra de direcciones y del historial cuanto antes.
      window.history.replaceState(null, '', window.location.pathname);
      const here = currentSalon();
      if (!s?.tokens?.accessToken || !s.user || !here || s.tenant?.slug !== here) {
        window.location.replace('/login');
        return;
      }
      const current = loadSession();
      if (current && String(current.user.id) !== String(s.user.id)) {
        // Ya hay otra cuenta abierta en este telefono: no se cambia sin que ella lo pida.
        window.location.replace('/dashboard');
        return;
      }
      try {
        const res = await fetch(`${apiFor(here)}/api/auth/me/`, {
          headers: { Authorization: `Bearer ${s.tokens.accessToken}` },
        });
        if (!res.ok) throw new Error('sesion no valida');
        saveSession(s);
        window.location.replace('/dashboard');
      } catch {
        window.location.replace('/login');
      }
    })();
  }, []);
  return <p className="p-8 text-center text-sm text-fg-muted">Abriendo tu salon...</p>;
}
