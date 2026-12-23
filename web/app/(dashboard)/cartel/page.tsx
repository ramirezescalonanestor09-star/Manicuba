'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer } from 'lucide-react';

import { loadSession } from '@/lib/auth';
import { siteFor } from '@/lib/hosts';

/** Cartel imprimible con el QR de la app del salon. */
export default function CartelPage() {
  const [svg, setSvg] = useState('');
  const [png, setPng] = useState('');
  const session = typeof window !== 'undefined' ? loadSession() : null;
  const slug = session?.tenant.slug ?? '';
  const url = slug ? `${siteFor(slug)}/m/${slug}` : '';

  useEffect(() => {
    if (!url) return;
    const opts = { margin: 1, errorCorrectionLevel: 'M' as const };
    QRCode.toString(url, { ...opts, type: 'svg' }).then(setSvg).catch(() => {});
    QRCode.toDataURL(url, { ...opts, width: 1024 }).then(setPng).catch(() => {});
  }, [url]);

  if (!session) return null;

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-primary">Cartel con QR</h1>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={() => window.print()}>
            <Printer size={16} /> Imprimir
          </button>
          {png && (
            <a className="btn-ghost" href={png} download={`qr-${slug}.png`}>
              <Download size={16} /> Solo el QR
            </a>
          )}
        </div>
      </div>
      <p className="no-print text-sm text-fg-soft">
        Pegalo en tu salon o mandalo por WhatsApp. Al escanearlo, la clienta abre tu app y pide
        su cita.
      </p>

      <div className="poster mx-auto max-w-md rounded-3xl border border-border bg-white p-8 text-center text-neutral-900">
        <p className="text-sm font-semibold uppercase tracking-widest text-neutral-500">
          Pide tu cita sin escribirme
        </p>
        <h2 className="mt-2 font-display text-3xl font-bold">{session.tenant.businessName}</h2>
        <div
          className="mx-auto mt-6 w-64 max-w-full [&>svg]:h-auto [&>svg]:w-full"
          role="img"
          aria-label="Codigo QR de la app del salon"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <ol className="mx-auto mt-6 max-w-xs space-y-1 text-left text-sm text-neutral-700">
          <li>1. Abre la camara de tu telefono y apunta al codigo.</li>
          <li>2. Elige el servicio y la hora que te conviene.</li>
          <li>3. Recibe tu precio y confirma tu cita.</li>
        </ol>
        <p className="mt-6 break-all text-xs text-neutral-500">{url.replace(/^https?:\/\//, '')}</p>
      </div>
    </div>
  );
}
