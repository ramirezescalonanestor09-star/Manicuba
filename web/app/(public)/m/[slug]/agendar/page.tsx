'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { takePendingIdea } from '@/lib/nail-ideas';
import { shrinkImages } from '@/lib/shrink-image';
import { SlotPicker } from '@/components/SlotPicker';
import Link from 'next/link';
import {
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  Heart,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

import { apiFor, siteUrl } from '@/lib/hosts';
import { publicApi } from '@/lib/api';
import { getReferral, rememberRequest, saveClientKey } from '@/lib/me';

interface ServiceOption {
  id: string | number;
  name: string;
  durationMin: number;
}

interface FormState {
  fullName: string;
  phone: string;
  email: string;
  description: string;
  allergiesNote: string;
  budgetEstimate: string;
  preferredCurrency: 'CUP' | 'MLC' | 'USD' | '';
  preferredChannel: 'WHATSAPP' | 'TELEGRAM' | 'EMAIL' | 'SMS' | 'INAPP' | '';
  requestedSlot: string;
  consentContact: boolean;
}

export default function AgendarPage() {
  const router = useRouter();
  const params = useParams<{ slug: string }>();
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ token: string } | null>(null);

  const [form, setForm] = useState<FormState>({
    fullName: '',
    phone: '',
    email: '',
    description: '',
    allergiesNote: '',
    budgetEstimate: '',
    preferredCurrency: '',
    preferredChannel: '',
    requestedSlot: '',
    consentContact: false,
  });

  // "Quiero este" (?diseno=<id>) y hueco ofrecido por la lista de espera (?hueco=<fecha>).
  const [design, setDesign] = useState<{ id: string; storageKey: string; caption: string | null } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const slot = q.get('hueco');
    if (slot && !Number.isNaN(new Date(slot).getTime())) {
      const d = new Date(slot);
      const pad = (n: number) => String(n).padStart(2, '0');
      const local = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      setForm((f) => ({ ...f, requestedSlot: local }));
    }
    // Idea elegida en "Juega con ideas": llega como foto de referencia y texto.
    if (q.get('idea')) {
      const idea = takePendingIdea();
      if (idea) {
        setForm((f) => (f.description ? f : { ...f, description: idea.text }));
        if (idea.image) {
          fetch(idea.image)
            .then((r) => r.blob())
            .then((blob) => {
              const file = new File([blob], 'idea.jpg', { type: 'image/jpeg' });
              setFiles((curr) => (curr.length ? curr : [file]));
              setPreviews((curr) => (curr.length ? curr : [URL.createObjectURL(file)]));
            })
            .catch(() => undefined);
        }
      }
    }
    const wanted = q.get('diseno');
    const wantedService = q.get('servicio');
    publicApi<{
      services: ServiceOption[];
      galleryItems: Array<{ id: string; storageKey: string; caption: string | null }>;
    }>(`/public/tenants/${params.slug}`)
      .then((t) => {
        setServices(t.services);
        // Servicio tocado en la portada del salon (?servicio=<id>).
        const picked = t.services.find((s) => String(s.id) === wantedService);
        if (picked) setServiceId(String(picked.id));
        const hit = wanted ? t.galleryItems.find((g) => String(g.id) === wanted) : null;
        if (!hit) return;
        setDesign(hit);
        setForm((f) =>
          f.description ? f : { ...f, description: `Quiero un diseño como este${hit.caption ? ` (${hit.caption})` : ''}.` },
        );
      })
      .catch(() => undefined);
  }, [params.slug]);

  const [services, setServices] = useState<ServiceOption[]>([]);
  const [serviceId, setServiceId] = useState('');
  const chosenService = services.find((s) => String(s.id) === serviceId) ?? null;

  function update<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm({ ...form, [k]: v });
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const list = e.target.files ? Array.from(e.target.files).slice(0, 5) : [];
    setFiles(list);
    setPreviews(list.map((f) => URL.createObjectURL(f)));
  }

  function removeFile(idx: number) {
    setFiles((curr) => curr.filter((_, i) => i !== idx));
    setPreviews((curr) => curr.filter((_, i) => i !== idx));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        fullName: form.fullName,
        phone: form.phone,
        email: form.email || undefined,
        // Con un servicio elegido, los detalles son opcionales.
        description: form.description.trim() || 'Sin más detalles por ahora.',
        serviceId: chosenService ? Number(chosenService.id) : undefined,
        allergiesNote: form.allergiesNote || undefined,
        budgetEstimate: form.budgetEstimate ? Number(form.budgetEstimate) : undefined,
        preferredCurrency: form.preferredCurrency || undefined,
        preferredChannel: form.preferredChannel || undefined,
        requestedSlot: form.requestedSlot
          ? new Date(form.requestedSlot).toISOString()
          : undefined,
        consentContact: form.consentContact,
        inspirationId: design ? Number(design.id) : undefined,
        ref: getReferral() || undefined,
      };
      const fd = new FormData();
      fd.append('payload', JSON.stringify(payload));
      (await shrinkImages(files)).forEach((f) => fd.append('images', f));

      const res = await fetch(`${apiFor(params.slug)}/api/public/tenants/${params.slug}/requests/`, {
        method: 'POST',
        body: fd,
      });
      if (!res.ok) {
        // El servidor responde {detail, errors}: se muestra el primer motivo, no el JSON.
        const body = await res.json().catch(() => null);
        const first = body?.errors ? Object.values(body.errors).flat()[0] : null;
        throw new Error(String(first || body?.detail || 'No se pudo enviar la solicitud. Inténtalo de nuevo.'));
      }
      const json = await res.json();
      // Este telefono queda reconocido: la solicitud aparecera en "Mis citas".
      rememberRequest(json.publicToken);
      if (json.clientKey) saveClientKey(json.clientKey);
      setDone({ token: json.publicToken });
      setTimeout(() => router.push(`/r/${json.publicToken}`), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-primary to-accent text-white shadow-lg">
          <Check size={32} />
        </div>
        <h1 className="mt-5 font-display text-3xl font-bold">¡Solicitud enviada!</h1>
        <p className="mt-3 text-fg-soft">
          Te llevamos a tu página de seguimiento. Guarda este enlace por si acaso:
        </p>
        <p className="mt-3 break-all rounded-2xl bg-surface-2 px-3 py-2 text-xs text-primary">
          {siteUrl()}/r/{done.token}
        </p>
      </main>
    );
  }

  return (
    <div>
      <header className="sticky top-0 z-30 glass">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Link href={`/m/${params.slug}`} className="flex items-center gap-2 text-fg-soft hover:text-fg">
            <ChevronLeft size={18} />
            <span className="text-sm">Volver</span>
          </Link>
          <span className="text-sm font-semibold">Pedir cotización</span>
          <span className="w-16" />
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-28 pt-6 md:px-6">
        <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">
          Cuéntanos <span className="heading-grad">tu inspiración</span>
        </h1>
        <p className="mt-2 text-fg-soft">
          Sube fotos, describe tu idea y recibe una cotización personalizada.
        </p>

        {design && (
          <div className="card mt-4 flex items-center gap-3">
            <img
              src={`/files/${design.storageKey}`}
              alt={design.caption ?? 'Diseño elegido'}
              className="h-16 w-16 shrink-0 rounded-xl object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Quieres este diseño</p>
              <p className="truncate text-sm text-fg-soft">
                {design.caption ?? 'Tu manicuri lo verá junto a tu solicitud.'}
              </p>
            </div>
            <button type="button" onClick={() => setDesign(null)} className="btn-ghost text-xs">
              Quitar
            </button>
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-8 space-y-6">
          <Section
            step={1}
            icon={<Heart size={16} />}
            title="¿Quién eres?"
            description="Para poder contactarte con la cotización."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Tu nombre</label>
                <input
                  className="input"
                  required
                  value={form.fullName}
                  onChange={(e) => update('fullName', e.target.value)}
                />
              </div>
              <div>
                <label className="label">Teléfono</label>
                <input
                  className="input"
                  required
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+53 5555 1234"
                  value={form.phone}
                  onChange={(e) => update('phone', e.target.value)}
                />
              </div>
            </div>
            <div className="mt-4">
              <label className="label">Correo (opcional)</label>
              <input
                className="input"
                type="email"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
              />
            </div>
          </Section>

          <Section
            step={2}
            icon={<Sparkles size={16} />}
            title="¿Qué quieres?"
            description="Mientras más detalles, más precisa la cotización."
          >
            {services.length > 0 && (
              <div className="mb-4">
                <p className="label">Servicio</p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Servicio">
                  {services.map((s) => {
                    const on = String(s.id) === serviceId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setServiceId(on ? '' : String(s.id))}
                        className={
                          'rounded-full border px-4 py-2 text-sm font-medium transition ' +
                          (on
                            ? 'border-primary bg-primary-soft text-primary'
                            : 'border-border bg-surface text-fg-soft')
                        }
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-fg-muted">
                  {chosenService
                    ? `${chosenService.durationMin} min. El precio final te lo confirma la manicuri.`
                    : 'Opcional: si aún no lo tienes claro, descríbelo abajo.'}
                </p>
              </div>
            )}
            <textarea
              className="input min-h-[120px]"
              required={!chosenService}
              minLength={5}
              placeholder="Cuéntanos colores, estilo, longitud, ocasión..."
              value={form.description}
              onChange={(e) => update('description', e.target.value)}
            />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Alergias o cuidados</label>
                <input
                  className="input"
                  placeholder="ej: alérgica al acrílico"
                  value={form.allergiesNote}
                  onChange={(e) => update('allergiesNote', e.target.value)}
                />
              </div>
              <div>
                <label className="label">Presupuesto aprox</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  placeholder="Opcional"
                  value={form.budgetEstimate}
                  onChange={(e) => update('budgetEstimate', e.target.value)}
                />
              </div>
            </div>
          </Section>

          <Section
            step={3}
            icon={<Camera size={16} />}
            title="Fotos de inspiración"
            description="Hasta 5 fotos. JPG, PNG o WebP."
          >
            <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-border-strong bg-surface-2 px-4 py-8 text-center transition hover:border-primary hover:bg-primary-soft/40">
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={onFileChange}
                className="hidden"
              />
              <Upload className="mx-auto text-fg-muted" size={28} />
              <p className="mt-2 text-sm font-medium">Toca para subir fotos</p>
              <p className="mt-1 text-xs text-fg-muted">o arrastra desde tu galería</p>
            </label>
            {previews.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {previews.map((src, i) => (
                  <div key={i} className="relative">
                    <img
                      src={src}
                      alt=""
                      className="aspect-square w-full rounded-xl object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeFile(i)}
                      className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-fg text-bg shadow-md"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section
            step={4}
            icon={<Calendar size={16} />}
            title="Cuándo y cómo"
            description="Tus preferencias para que la manicuri se adapte."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Moneda preferida</label>
                <select
                  className="select"
                  value={form.preferredCurrency}
                  onChange={(e) => update('preferredCurrency', e.target.value as never)}
                >
                  <option value="">Sin preferencia</option>
                  <option value="CUP">CUP</option>
                  <option value="MLC">MLC</option>
                  <option value="USD">USD</option>
                </select>
              </div>
              <div>
                <label className="label">¿Cómo prefieres que te contactemos?</label>
                <select
                  className="select"
                  value={form.preferredChannel}
                  onChange={(e) => update('preferredChannel', e.target.value as never)}
                >
                  <option value="">Cualquiera</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="TELEGRAM">Telegram</option>
                  <option value="EMAIL">Correo</option>
                  <option value="SMS">SMS</option>
                  <option value="INAPP">Aquí mismo (chat)</option>
                </select>
              </div>
            </div>
            <div className="mt-4">
              <p className="label">Día y hora que prefieres (opcional)</p>
              <SlotPicker
                slug={params.slug}
                serviceId={chosenService?.id}
                value={form.requestedSlot}
                onChange={(iso) => update('requestedSlot', iso)}
              />
            </div>
          </Section>

          <label className="card flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-primary"
              required
              checked={form.consentContact}
              onChange={(e) => update('consentContact', e.target.checked)}
            />
            <span className="text-fg-soft">
              Acepto que la manicuri me contacte por mi teléfono o correo para esta solicitud.
            </span>
          </label>

          {error && (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn-primary w-full justify-center text-base"
            disabled={submitting}
          >
            {submitting ? 'Enviando...' : 'Enviar solicitud'}
          </button>
        </form>
      </main>
    </div>
  );
}

function Section({
  step,
  icon,
  title,
  description,
  children,
}: {
  step: number;
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card animate-fade-up">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-2xl bg-primary-soft text-primary">
          {icon}
        </span>
        <div>
          <p className="text-xs uppercase tracking-wide text-fg-muted">Paso {step}</p>
          <h2 className="text-lg font-semibold">{title}</h2>
        </div>
      </div>
      <p className="mt-2 text-sm text-fg-soft">{description}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}
