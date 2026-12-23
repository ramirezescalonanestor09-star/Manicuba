'use client';

import { Share, SquarePlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'manicuba.install.dismissed';

/** Invita a la clienta a guardar la app del salon en su pantalla de inicio. */
export function InstallSalonApp({ businessName }: { businessName: string }) {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [mode, setMode] = useState<'hidden' | 'android' | 'ios'>('hidden');
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      /* sin almacenamiento: se muestra igual */
    }
    if (standalone || dismissed) return;

    // Android / Chrome: el navegador avisa cuando la pagina se puede instalar.
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
      setMode('android');
    };
    const onInstalled = () => setMode('hidden');
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);

    // iPhone / iPad: no hay aviso; se explica el paso manual.
    const ua = navigator.userAgent;
    const isIos =
      /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (isIos) setMode('ios');

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (mode === 'hidden') return null;

  function dismiss() {
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
    setMode('hidden');
  }

  async function install() {
    if (mode === 'ios' || !promptEvent) {
      setShowSteps(true);
      return;
    }
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') setMode('hidden');
    setPromptEvent(null);
  }

  return (
    <aside className="card mx-auto mt-8 max-w-xl text-left" aria-label="Guardar la app">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary to-accent text-lg font-bold text-white">
          {businessName.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Guarda la app de {businessName}</p>
          <p className="text-sm text-fg-soft">
            Agenda y sigue tus citas desde tu pantalla de inicio. No ocupa espacio.
          </p>
        </div>
        <button onClick={dismiss} className="btn-icon shrink-0" aria-label="Ahora no">
          <X size={16} />
        </button>
      </div>

      {showSteps ? (
        <ol className="mt-4 space-y-2 text-sm text-fg-soft">
          <li className="flex items-center gap-2">
            <Share size={16} className="shrink-0 text-primary" />
            1. Toca el botón Compartir de tu navegador.
          </li>
          <li className="flex items-center gap-2">
            <SquarePlus size={16} className="shrink-0 text-primary" />
            2. Elige &quot;Añadir a pantalla de inicio&quot;.
          </li>
        </ol>
      ) : (
        <button onClick={install} className="btn-primary mt-4 w-full text-sm">
          Guardar en mi teléfono
        </button>
      )}
    </aside>
  );
}
