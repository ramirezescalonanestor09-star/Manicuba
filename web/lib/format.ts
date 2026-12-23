// Fechas siempre en la hora de Cuba: las paginas publicas se renderizan en el
// servidor, cuya zona horaria no es la de la manicuri.
const TZ = 'America/Havana';
const LOCALE = 'es-CU';

type DateInput = string | number | Date;

export function fmtDateTime(v: DateInput): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(v));
}

export function fmtDate(v: DateInput): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: TZ,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(v));
}

export function fmtTime(v: DateInput): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: TZ,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(v));
}

const STATUS_LABELS: Record<string, string> = {
  NEW: 'Nueva',
  REVIEWING: 'En revisión',
  QUOTED: 'Cotizada',
  ACCEPTED: 'Aceptada',
  REJECTED: 'Rechazada',
  EXPIRED: 'Vencida',
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
  NO_SHOW: 'No vino',
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

/**
 * Inicio o final de un dia (AAAA-MM-DD) en hora de Cuba, como instante ISO. `new Date(dia)`
 * lo tomaria como medianoche UTC: la tarde anterior en Cuba.
 */
export function havanaDay(day: string, end: boolean): string {
  const noonUtc = new Date(`${day}T12:00:00Z`);
  // Desfase de Cuba ese dia (cambia con el horario de verano).
  const local = new Date(noonUtc.toLocaleString('en-US', { timeZone: TZ }));
  const utc = new Date(noonUtc.toLocaleString('en-US', { timeZone: 'UTC' }));
  const offsetMin = Math.round((utc.getTime() - local.getTime()) / 60000);
  const base = Date.parse(`${day}T${end ? '23:59:59' : '00:00:00'}Z`);
  return new Date(base + offsetMin * 60000).toISOString();
}
