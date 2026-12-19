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
  REVIEWING: 'En revision',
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
