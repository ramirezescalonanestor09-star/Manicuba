'use client';

import { useEffect } from 'react';

import { saveSession } from '@/lib/auth';
import { readEntryPayload } from '@/lib/hosts';

type Incoming = Parameters<typeof saveSession>[0];

/** Llegada a la direccion del propio salon con la sesion recien abierta en otra. */
export default function EntrarPage() {
  useEffect(() => {
    const s = readEntryPayload(window.location.hash) as Incoming | null;
    if (s?.tokens?.accessToken && s.tenant?.slug && s.user) {
      saveSession(s);
      window.location.replace('/dashboard');
    } else {
      window.location.replace('/login');
    }
  }, []);
  return <p className="p-8 text-center text-sm text-fg-muted">Abriendo tu salon...</p>;
}
