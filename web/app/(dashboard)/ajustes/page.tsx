'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BRAND_THEMES, hex } from '@/lib/brand';
import { api } from '@/lib/api';
import { Notifications, ensurePushSubscribed, unsubscribePush } from '@/lib/notifications';
import { useToast } from '@/components/Toast';

interface Tenant {
  id: string;
  slug: string;
  businessName: string;
  ownerName: string;
  bio: string | null;
  brandTheme: string;
  retouchDays: number;
  birthdayDiscount: number;
  referralPoints: number;
  defaultCurrency: 'CUP' | 'MLC' | 'USD';
  loyaltyEvery: number;
  loyaltyDiscount: number;
  ratesCupPerUsd: number | null;
  ratesMlcPerUsd: number | null;
  autoQuote: boolean;
  cancelHours: number;
  faqs: Array<{ q: string; a: string }>;
  subscription: {
    status: 'trial' | 'active' | 'expired';
    paidUntil: string | null;
    daysLeft: number;
    priceUsd: string | null;
    referralCode: string | null;
    bonusDays: number;
    invited: number;
    rewarded: number;
  };
}

export default function AjustesPage() {
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  useEffect(() => {
    api<Tenant>('/tenant').then(setTenant).catch(() => {});
  }, []);

  if (!tenant) return <p className="text-primary">Cargando...</p>;

  function update<K extends keyof Tenant>(k: K, v: Tenant[K]) {
    setTenant({ ...tenant!, [k]: v });
  }

  async function save() {
    if (!tenant) return;
    setSaving(true);
    try {
    const updated = await api<Tenant>('/tenant', {
      method: 'PATCH',
      json: {
        businessName: tenant.businessName,
        ownerName: tenant.ownerName,
        bio: tenant.bio ?? '',
        brandTheme: tenant.brandTheme,
        retouchDays: tenant.retouchDays,
        birthdayDiscount: tenant.birthdayDiscount,
        referralPoints: tenant.referralPoints,
        defaultCurrency: tenant.defaultCurrency,
        loyaltyEvery: tenant.loyaltyEvery,
        loyaltyDiscount: tenant.loyaltyDiscount,
        ratesCupPerUsd: tenant.ratesCupPerUsd ?? undefined,
        ratesMlcPerUsd: tenant.ratesMlcPerUsd ?? undefined,
        autoQuote: tenant.autoQuote,
        cancelHours: tenant.cancelHours,
        faqs: (tenant.faqs ?? []).filter((f) => f.q.trim() && f.a.trim()),
      },
    });
    setTenant(updated);
    toast.success('Ajustes guardados');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-primary">Ajustes del negocio</h1>

      <div className="card grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Nombre del negocio</label>
          <input
            className="input"
            value={tenant.businessName}
            onChange={(e) => update('businessName', e.target.value)}
          />
        </div>
        <div>
          <label className="label">Tu nombre</label>
          <input
            className="input"
            value={tenant.ownerName}
            onChange={(e) => update('ownerName', e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Bio (visible en tu página pública)</label>
          <textarea
            className="input min-h-[80px]"
            value={tenant.bio ?? ''}
            onChange={(e) => update('bio', e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <p className="label">Color de tu app</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {BRAND_THEMES.map((t) => {
              const active = (tenant.brandTheme || 'rosa') === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update('brandTheme', t.key)}
                  className={
                    'flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition ' +
                    (active ? 'border-primary bg-primary-soft' : 'border-border bg-surface')
                  }
                >
                  <span
                    className="h-5 w-5 rounded-full"
                    style={{
                      background: `linear-gradient(135deg, ${hex(t.primary)}, ${hex(t.accent)})`,
                    }}
                  />
                  {t.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-fg-muted">
            Es el color del icono y de la página que ven tus clientas al guardar tu app.
          </p>
        </div>
        <div>
          <label className="label">Moneda por defecto</label>
          <select
            className="input"
            value={tenant.defaultCurrency}
            onChange={(e) => update('defaultCurrency', e.target.value as any)}
          >
            <option value="CUP">CUP</option>
            <option value="MLC">MLC</option>
            <option value="USD">USD</option>
          </select>
        </div>
        <div>
          <label className="label">Slug</label>
          <input className="input" value={tenant.slug} disabled />
        </div>
        <div>
          <label className="label">Fidelización: cada N citas</label>
          <input
            className="input"
            type="number"
            min="1"
            value={tenant.loyaltyEvery}
            onChange={(e) => update('loyaltyEvery', Number(e.target.value))}
          />
        </div>
        <div>
          <label className="label">Descuento (%)</label>
          <input
            className="input"
            type="number"
            min="0"
            max="100"
            value={tenant.loyaltyDiscount}
            onChange={(e) => update('loyaltyDiscount', Number(e.target.value))}
          />
        </div>
        <div>
          <label className="label">Retoque: avisar a los N días</label>
          <input
            className="input"
            type="number"
            min="7"
            max="120"
            value={tenant.retouchDays}
            onChange={(e) => update('retouchDays', Number(e.target.value))}
          />
        </div>
        <div>
          <label className="label">Descuento de cumpleaños (%)</label>
          <input
            className="input"
            type="number"
            min="0"
            max="100"
            value={tenant.birthdayDiscount}
            onChange={(e) => update('birthdayDiscount', Number(e.target.value))}
          />
        </div>
        <div>
          <label className="label">Puntos por invitar a una amiga</label>
          <input
            className="input"
            type="number"
            min="0"
            max="20"
            value={tenant.referralPoints}
            onChange={(e) => update('referralPoints', Number(e.target.value))}
          />
        </div>
        <div>
          <label className="label">Tasa CUP por USD</label>
          <input
            className="input"
            type="number"
            min="0"
            step="0.01"
            value={tenant.ratesCupPerUsd ?? ''}
            onChange={(e) =>
              update('ratesCupPerUsd', e.target.value ? Number(e.target.value) : null)
            }
          />
        </div>
        <div>
          <label className="label">Tasa MLC por USD</label>
          <input
            className="input"
            type="number"
            min="0"
            step="0.01"
            value={tenant.ratesMlcPerUsd ?? ''}
            onChange={(e) =>
              update('ratesMlcPerUsd', e.target.value ? Number(e.target.value) : null)
            }
          />
        </div>
      </div>

      <section className="card space-y-4">
        <h2 className="text-lg font-semibold">Menos trabajo a mano</h2>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0 accent-[rgb(var(--primary))]"
            checked={tenant.autoQuote}
            onChange={(e) => update('autoQuote', e.target.checked)}
          />
          <span>
            <span className="font-medium">Cotizar sola los servicios de precio fijo</span>
            <span className="block text-sm text-fg-soft">
              Si la clienta pide un servicio que tiene precio en {tenant.defaultCurrency} y no manda
              fotos, recibe el precio al momento y puede reservar su hora. Lo que lleva fotos o
              diseño a medida te sigue llegando para que lo valores tú.
            </span>
          </span>
        </label>
        <div>
          <label className="label" htmlFor="cancelHours">
            Aviso mínimo para que la clienta cancele o cambie su cita (horas)
          </label>
          <input
            id="cancelHours"
            className="input max-w-[140px]"
            type="number"
            min={0}
            max={168}
            value={tenant.cancelHours}
            onChange={(e) => update('cancelHours', Number(e.target.value))}
          />
          <p className="mt-1 text-xs text-fg-muted">
            Con menos aviso que ese, tiene que escribirte. Pon 0 para permitirlo siempre.
          </p>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">Preguntas frecuentes</h2>
        <p className="text-sm text-fg-soft">
          Lo que siempre te preguntan (dirección, formas de pago, cuánto dura...). Tus clientas lo
          ven en tu app y no tienes que responderlo cada vez.
        </p>
        {(tenant.faqs ?? []).map((f, i) => (
          <div key={i} className="grid gap-2 rounded-2xl border border-border p-3">
            <input
              className="input"
              placeholder="Pregunta. Ej: ¿Dónde estás?"
              aria-label={`Pregunta ${i + 1}`}
              maxLength={120}
              value={f.q}
              onChange={(e) =>
                update('faqs', tenant.faqs.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))
              }
            />
            <textarea
              className="input min-h-[64px]"
              placeholder="Respuesta"
              aria-label={`Respuesta ${i + 1}`}
              maxLength={400}
              value={f.a}
              onChange={(e) =>
                update('faqs', tenant.faqs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))
              }
            />
            <button
              type="button"
              className="justify-self-start text-sm text-red-600"
              onClick={() => update('faqs', tenant.faqs.filter((_, j) => j !== i))}
            >
              Quitar
            </button>
          </div>
        ))}
        {(tenant.faqs ?? []).length < 12 && (
          <button
            type="button"
            className="btn-ghost text-sm"
            onClick={() => update('faqs', [...(tenant.faqs ?? []), { q: '', a: '' }])}
          >
            + Agregar pregunta
          </button>
        )}
      </section>

      <button className="btn-primary" onClick={save} disabled={saving}>
        {saving ? 'Guardando...' : 'Guardar'}
      </button>

      <section className="card flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Cartel con código QR</h2>
          <p className="text-sm text-fg-soft">Para imprimir y pegar en tu salón o compartir como imagen.</p>
        </div>
        <Link href="/cartel" className="btn-ghost shrink-0">Ver cartel</Link>
      </section>

      <SubscriptionCard sub={tenant.subscription} salon={tenant.businessName} />
      <CareTipsSection />
      <BackupCard />
      <NotificationsSection />
    </div>
  );
}

function SubscriptionCard({ sub, salon }: { sub: Tenant['subscription']; salon: string }) {
  const toast = useToast();
  if (!sub) return null;
  const link = sub.referralCode ? `${window.location.origin}/registro?ref=${sub.referralCode}` : '';
  const message = `Uso Manicuba para llevar mis citas y clientas de ${salon}. Pruébala un mes gratis: ${link}`;
  const until = sub.paidUntil
    ? new Date(sub.paidUntil).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })
    : null;
  const label =
    sub.status === 'trial' ? 'Mes de prueba' : sub.status === 'active' ? 'Activa' : 'Vencida';

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Enlace copiado');
    } catch {
      toast.error('No se pudo copiar');
    }
  }

  return (
    <section className="card mt-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Tu suscripción</h2>
        <span className={sub.status === 'expired' ? 'chip border-red-500/40 text-red-600' : 'chip-primary'}>
          {label}
        </span>
      </div>
      <p className="text-sm text-fg-soft">
        {sub.status === 'expired'
          ? `Venció${until ? ` el ${until}` : ''}. Escríbenos para renovarla.`
          : `Te quedan ${sub.daysLeft} días, hasta el ${until}.`}
        {sub.priceUsd ? ` Precio: ${sub.priceUsd} USD al mes.` : ''}
      </p>
      {link && (
        <div className="rounded-2xl bg-primary-soft/60 p-4">
          <p className="font-semibold">Invita a otra manicuri y gana un mes gratis</p>
          <p className="mt-1 text-sm text-fg-soft">
            Ella empieza con su mes de prueba. Cuando haga su primer pago, tú ganas {sub.bonusDays}{' '}
            días. Has invitado a {sub.invited}
            {sub.rewarded > 0 ? ` y ya ganaste ${sub.rewarded * sub.bonusDays} días` : ''}.
          </p>
          <p className="mt-3 break-all rounded-xl bg-surface px-3 py-2 text-xs text-fg-soft">{link}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              className="btn-primary text-sm"
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noreferrer"
            >
              Enviar por WhatsApp
            </a>
            <button className="btn-ghost text-sm" onClick={copy}>
              Copiar enlace
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function BackupCard() {
  async function download() {
    const session = (await import('@/lib/auth')).loadSession();
    const { apiFor, currentSalon } = await import('@/lib/hosts');
    const apiUrl = apiFor(currentSalon());
    const res = await fetch(`${apiUrl}/api/tenant/backup`, {
      headers: { Authorization: `Bearer ${session?.accessToken}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manicuba-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="card">
      <h2 className="text-lg font-semibold text-primary">Respaldo</h2>
      <p className="mt-2 text-sm text-fg-soft">
        Descarga un JSON con todos tus datos (clientas, servicios, citas, gastos, plantillas,
        galería). Útil para guardar copia local.
      </p>
      <button onClick={download} className="btn-primary mt-3">
        Descargar respaldo
      </button>
    </section>
  );
}

interface Preference {
  id: number | null;
  eventType: string;
  channels: string[];
  enabled: boolean;
}

const ALL_CHANNELS = ['INAPP', 'EMAIL', 'SMS', 'PUSH'] as const;
const CHANNEL_LABELS: Record<string, string> = { INAPP: 'App', EMAIL: 'Correo', SMS: 'SMS', PUSH: 'Push' };

const EVENT_LABELS: Record<string, string> = {
  NEW_REQUEST: 'Nueva solicitud entrante',
  NEW_MESSAGE: 'Nuevo mensaje de clienta',
  QUOTE_ACCEPTED: 'Cotización aceptada',
  QUOTE_REJECTED: 'Cotización rechazada',
  PAYMENT_RECORDED: 'Pago registrado',
  UPCOMING_REMINDER_OPERATOR: 'Recordatorio de cita (operadora)',
  QUOTE_RECEIVED: 'A la clienta: cotización recibida',
  APPOINTMENT_CONFIRMED: 'A la clienta: cita confirmada',
  APPOINTMENT_CANCELLED: 'A la clienta: cita cancelada',
  APPOINTMENT_RESCHEDULED: 'A la clienta: cita reagendada',
  UPCOMING_REMINDER_CLIENT: 'A la clienta: recordatorio',
};

function NotificationsSection() {
  const [prefs, setPrefs] = useState<Preference[] | null>(null);
  const [pushState, setPushState] = useState<'unknown' | 'on' | 'off' | 'denied'>('unknown');
  const toast = useToast();

  async function load() {
    const list = await Notifications.getPreferences();
    setPrefs(list);
  }

  useEffect(() => {
    load().catch(() => {});
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'denied') setPushState('denied');
      else if (Notification.permission === 'granted') {
        navigator.serviceWorker?.ready.then(async (r) => {
          const s = await r.pushManager.getSubscription();
          setPushState(s ? 'on' : 'off');
        });
      } else setPushState('off');
    }
  }, []);

  async function togglePush() {
    if (pushState === 'on') {
      await unsubscribePush();
      setPushState('off');
      toast.success('Push desactivado');
    } else {
      const res = await ensurePushSubscribed();
      if (res.ok) {
        setPushState('on');
        toast.success('Push activado');
      } else if (res.reason === 'denied') {
        setPushState('denied');
        toast.error('Permiso denegado por el navegador');
      } else {
        toast.error('No se pudo activar: ' + res.reason);
      }
    }
  }

  async function toggleChannel(p: Preference, ch: string) {
    const next = p.channels.includes(ch) ? p.channels.filter((c) => c !== ch) : [...p.channels, ch];
    await Notifications.updatePreference(p.eventType, next, p.enabled);
    load();
  }

  async function toggleEnabled(p: Preference) {
    await Notifications.updatePreference(p.eventType, p.channels, !p.enabled);
    load();
  }

  return (
    <section id="notificaciones" className="card">
      <h2 className="text-lg font-semibold">Notificaciones</h2>
      <p className="mt-1 text-sm text-fg-soft">
        Elige por dónde recibir avisos. El push funciona en Chrome, Firefox y Safari 16.4+
        (iPhone con la app añadida a la pantalla de inicio).
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-2 p-4">
        <div>
          <p className="font-semibold">Notificaciones push</p>
          <p className="text-xs text-fg-muted">
            Estado: {pushState === 'on' ? 'activas' : pushState === 'denied' ? 'denegadas' : 'desactivadas'}
          </p>
        </div>
        <button
          onClick={togglePush}
          disabled={pushState === 'denied'}
          className={pushState === 'on' ? 'btn-ghost' : 'btn-primary'}
        >
          {pushState === 'on' ? 'Desactivar' : 'Activar'}
        </button>
      </div>

      {prefs === null ? (
        <p className="mt-4 text-sm text-fg-muted">Cargando preferencias...</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-fg-muted">
                <th className="py-2 pr-2">Evento</th>
                {ALL_CHANNELS.map((c) => (
                  <th key={c} className="px-1 py-2 text-center">{CHANNEL_LABELS[c]}</th>
                ))}
                <th className="pl-2 text-right">Activo</th>
              </tr>
            </thead>
            <tbody>
              {prefs.map((p) => (
                <tr key={p.eventType} className="border-t border-border">
                  <td className="py-2 pr-2">{EVENT_LABELS[p.eventType] ?? p.eventType}</td>
                  {ALL_CHANNELS.map((c) => (
                    <td key={c} className="px-1 py-2 text-center">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={p.channels.includes(c)}
                        onChange={() => toggleChannel(p, c)}
                        disabled={!p.enabled}
                      />
                    </td>
                  ))}
                  <td className="py-2 pl-2 text-right">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={p.enabled}
                      onChange={() => toggleEnabled(p)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

interface CareTip {
  id: number;
  title: string;
  body: string;
}

const SUGGESTED_TIPS = [
  { title: 'Las primeras 24 horas', body: 'Evita el agua muy caliente y usa guantes para limpiar o fregar.' },
  { title: 'Hidrata tus cutículas', body: 'Un poco de aceite cada noche hace que el trabajo dure más y se vea mejor.' },
  { title: 'No las uses de herramienta', body: 'Abrir latas o raspar con las uñas las levanta. Usa la yema de los dedos.' },
];

function CareTipsSection() {
  const [tips, setTips] = useState<CareTip[]>([]);
  const [form, setForm] = useState({ title: '', body: '' });

  async function load() {
    setTips(await api<CareTip[]>('/care-tips'));
  }
  useEffect(() => {
    load().catch(() => {});
  }, []);

  async function add(tip: { title: string; body: string }) {
    await api('/care-tips', { method: 'POST', json: { ...tip, position: tips.length } });
    setForm({ title: '', body: '' });
    load();
  }
  async function remove(id: number) {
    await api(`/care-tips/${id}`, { method: 'DELETE' });
    load();
  }

  return (
    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Consejos de cuidado</h2>
      <p className="text-sm text-fg-soft">
        Tus clientas los ven en tu app. Ayudan a que el trabajo les dure más.
      </p>
      {tips.map((t) => (
        <div key={t.id} className="flex items-start justify-between gap-3 rounded-2xl bg-surface-2 p-3">
          <div className="min-w-0">
            <p className="font-medium">{t.title}</p>
            <p className="text-sm text-fg-soft">{t.body}</p>
          </div>
          <button onClick={() => remove(t.id)} className="btn-ghost shrink-0 text-xs">
            Quitar
          </button>
        </div>
      ))}
      {tips.length === 0 && (
        <button
          type="button"
          className="btn-ghost text-sm"
          onClick={async () => {
            for (const t of SUGGESTED_TIPS) await add(t);
          }}
        >
          Usar 3 consejos sugeridos
        </button>
      )}
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add(form).catch(() => {});
        }}
      >
        <input
          id="tip-title"
          className="input"
          placeholder="Título (ej. Después del gel)"
          maxLength={80}
          required
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
        <textarea
          id="tip-body"
          className="input"
          placeholder="El consejo, en una o dos frases"
          maxLength={400}
          required
          value={form.body}
          onChange={(e) => setForm({ ...form, body: e.target.value })}
        />
        <button className="btn-primary text-sm">Agregar consejo</button>
      </form>
    </section>
  );
}
