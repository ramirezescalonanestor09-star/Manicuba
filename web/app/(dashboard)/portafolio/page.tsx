'use client';

import { useEffect, useRef, useState } from 'react';
import { Share2, Trash2 } from 'lucide-react';

import { shrinkImage } from '@/lib/shrink-image';
import { api } from '@/lib/api';
import { siteUrl } from '@/lib/hosts';
import { loadSession } from '@/lib/auth';
import { useToast } from '@/components/Toast';
import { EmptyState, useConfirm } from '@/components/UI';

interface Item {
  id: string;
  storageKey: string;
  caption: string | null;
}

/** WhatsApp e Instagram no aceptan WebP al compartir: se convierte a JPEG. */
async function toJpegFile(src: string, name: string): Promise<File> {
  const blob = await (await fetch(src)).blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo preparar la foto');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  const jpeg = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.9),
  );
  if (!jpeg) throw new Error('No se pudo preparar la foto');
  return new File([jpeg], name, { type: 'image/jpeg' });
}

export default function PortafolioPage() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sharing, setSharing] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const { confirm, dialog } = useConfirm();

  async function load() {
    try {
      setItems(await api<Item[]>('/gallery'));
    } catch (err) {
      setItems([]);
      toast.error(err instanceof Error ? err.message : 'Error');
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('image', await shrinkImage(file, 2000));
    if (caption) fd.append('caption', caption);
    setUploading(true);
    try {
      await api('/gallery', { method: 'POST', body: fd });
      setCaption('');
      if (fileRef.current) fileRef.current.value = '';
      toast.success('Foto subida');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo subir la foto');
    } finally {
      setUploading(false);
    }
  }

  async function remove(id: string) {
    const ok = await confirm('¿Eliminar esta foto? Dejará de verse en tu página pública.');
    if (!ok) return;
    try {
      await api(`/gallery/${id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar');
    }
  }

  async function share(g: Item) {
    const session = loadSession();
    const link = session ? `${siteUrl()}/m/${session.tenant.slug}` : siteUrl();
    const text = [g.caption, `Agenda tu cita: ${link}`].filter(Boolean).join('\n');
    setSharing(g.id);
    try {
      const file = await toJpegFile(`/files/${g.storageKey}`, `manicuba-${g.id}.jpg`);
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return;
      }
      // Sin menu de compartir (computadora): descarga la foto y copia el texto.
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
      await navigator.clipboard?.writeText(text).catch(() => undefined);
      toast.show('Foto descargada y texto copiado: pégalo donde la publiques.');
    } catch (err) {
      // AbortError: cerro el menu de compartir sin elegir nada.
      if ((err as Error)?.name !== 'AbortError') {
        toast.error('No se pudo compartir la foto');
      }
    } finally {
      setSharing(null);
    }
  }

  return (
    <div className="space-y-4">
      {dialog}
      <h1 className="font-display text-2xl font-bold">Portafolio</h1>

      <form onSubmit={upload} className="card flex flex-col gap-3 sm:flex-row sm:items-end">
        <input ref={fileRef} type="file" accept="image/*" required className="min-w-0 text-sm" />
        <input
          className="input"
          placeholder="Descripción (opcional)"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
        <button className="btn-primary" disabled={uploading}>
          {uploading ? 'Subiendo...' : 'Subir'}
        </button>
      </form>

      {items && items.length === 0 && (
        <EmptyState
          title="Tu portafolio está vacío"
          description="Sube fotos de tus trabajos: se muestran en tu página pública."
        />
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items?.map((g) => (
          <figure key={g.id} className="overflow-hidden rounded-2xl border border-border bg-surface">
            <img
              src={`/files/${g.storageKey}`}
              alt={g.caption ?? ''}
              className="aspect-square w-full object-cover"
            />
            {g.caption && (
              <figcaption className="truncate px-3 pt-2 text-xs text-fg-soft">{g.caption}</figcaption>
            )}
            <div className="flex items-center justify-between gap-1 p-2">
              <button
                type="button"
                onClick={() => share(g)}
                disabled={sharing === g.id}
                className="btn-ghost flex-1 text-xs"
              >
                <Share2 size={14} /> {sharing === g.id ? 'Preparando...' : 'Compartir'}
              </button>
              <button
                type="button"
                onClick={() => remove(g.id)}
                className="btn-icon"
                aria-label="Eliminar foto"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </figure>
        ))}
      </div>
    </div>
  );
}
