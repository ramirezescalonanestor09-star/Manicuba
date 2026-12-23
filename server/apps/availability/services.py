"""Reglas de disponibilidad (equivalente a availability.service.ts del Node).

`assert_slot_free(start, end, ignore_appointment_id=None)` lanza ValidationError si:
- end <= start
- hay una cita CONFIRMED/PENDING que se solapa
- el dia tiene una excepcion BLOCKED que cubre el slot
- no cae dentro de ninguna ventana configurada (cuando hay alguna)
"""
from __future__ import annotations

from datetime import datetime, time

from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.appointments.models import Appointment

from .models import AvailabilityException, AvailabilityWindow, ExceptionType


def _hhmm(dt: datetime) -> time:
    return time(dt.hour, dt.minute)


def _overlap(a_start: time, a_end: time, b_start: time, b_end: time) -> bool:
    return a_start < b_end and a_end > b_start


def lock_agenda() -> None:
    """Una sola reserva a la vez por salon.

    Comprobar que la hora esta libre y crear la cita son dos pasos: sin candado, dos
    clientas que aceptan a la vez pasan las dos la comprobacion. El candado dura hasta
    que termina la transaccion, asi que quien llama debe estar dentro de `atomic()`.
    """
    from django.db import connection

    with connection.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [f"agenda:{connection.schema_name}"])


def assert_slot_free(
    start_at: datetime,
    end_at: datetime,
    ignore_appointment_id: int | None = None,
) -> None:
    if end_at <= start_at:
        raise ValidationError({"end_at": "La hora final debe ser después del inicio"})
    lock_agenda()

    overlapping = Appointment.objects.filter(
        status__in=("PENDING", "CONFIRMED"),
        start_at__lt=end_at,
        end_at__gt=start_at,
    )
    if ignore_appointment_id:
        overlapping = overlapping.exclude(id=ignore_appointment_id)
    if overlapping.exists():
        raise ValidationError({"detail": "Ya existe una cita en ese horario"})

    # Horarios y bloqueos se definen en hora del salon: las fechas llegan en UTC y hay
    # que pasarlas a hora local antes de comparar (si no, las 4 p.m. cuentan como 9 p.m.).
    start_at = timezone.localtime(start_at)
    end_at = timezone.localtime(end_at)
    day_of_week = start_at.weekday()  # 0 = lunes
    # Convertimos a 0=domingo como el schema original:
    day_of_week = (day_of_week + 1) % 7
    start_t = _hhmm(start_at)
    end_t = _hhmm(end_at)
    windows = list(AvailabilityWindow.objects.filter(day_of_week=day_of_week))
    exceptions = list(AvailabilityException.objects.filter(date=start_at.date()))

    blocked = next((e for e in exceptions if e.type == ExceptionType.BLOCKED), None)
    if blocked:
        within = (
            _overlap(start_t, end_t, blocked.start_time, blocked.end_time)
            if (blocked.start_time and blocked.end_time)
            else True
        )
        if within:
            raise ValidationError({"detail": "Ese día está bloqueado"})

    extras = [e for e in exceptions if e.type == ExceptionType.EXTRA]
    candidates = [(w.start_time, w.end_time) for w in windows] + [
        (e.start_time, e.end_time) for e in extras if e.start_time and e.end_time
    ]
    if not candidates:
        # Salon sin ningun horario configurado: se acepta cualquier hora. Pero si tiene
        # horario y ese dia no trabaja (domingo, por ejemplo), el dia esta cerrado.
        if not AvailabilityWindow.objects.exists():
            return
        raise ValidationError({"detail": "Ese día no trabajas según tu horario"})

    if not any(s <= start_t and end_t <= e for s, e in candidates):
        raise ValidationError({"detail": "Esa hora está fuera de tu horario disponible"})


def free_slots(day, duration_min: int = 60, step_min: int = 30) -> list[datetime]:
    """Horas de inicio libres de un dia (hora del salon) para una cita de esa duracion.

    Respeta horario, bloqueos, citas ya puestas y deja al menos una hora de margen.
    Sin horario configurado no devuelve nada: la manicuri coordina la hora a mano.
    """
    from datetime import timedelta

    tz = timezone.get_current_timezone()
    dow = (day.weekday() + 1) % 7
    exceptions = list(AvailabilityException.objects.filter(date=day))
    ranges = [(w.start_time, w.end_time) for w in AvailabilityWindow.objects.filter(day_of_week=dow)]
    ranges += [
        (e.start_time, e.end_time)
        for e in exceptions
        if e.type == ExceptionType.EXTRA and e.start_time and e.end_time
    ]
    blocks = [e for e in exceptions if e.type == ExceptionType.BLOCKED]
    if any(not (b.start_time and b.end_time) for b in blocks):
        return []  # dia completo bloqueado

    day_start = datetime.combine(day, time(0, 0), tzinfo=tz)
    busy = list(
        Appointment.objects.filter(
            status__in=("PENDING", "CONFIRMED"),
            start_at__lt=day_start + timedelta(days=1),
            end_at__gt=day_start,
        ).values_list("start_at", "end_at")
    )
    earliest = timezone.now() + timedelta(hours=1)
    length = timedelta(minutes=duration_min)
    out: set[datetime] = set()
    for start_t, end_t in ranges:
        cur = datetime.combine(day, start_t, tzinfo=tz)
        limit = datetime.combine(day, end_t, tzinfo=tz)
        while cur + length <= limit:
            end = cur + length
            free = cur >= earliest and not any(s < end and e > cur for s, e in busy)
            if free and not any(
                _overlap(cur.time(), end.time(), b.start_time, b.end_time) for b in blocks
            ):
                out.add(cur)
            cur += timedelta(minutes=step_min)
    return sorted(out)
