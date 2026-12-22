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


def assert_slot_free(
    start_at: datetime,
    end_at: datetime,
    ignore_appointment_id: int | None = None,
) -> None:
    if end_at <= start_at:
        raise ValidationError({"end_at": "La hora final debe ser despues del inicio"})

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
            raise ValidationError({"detail": "Ese dia esta bloqueado"})

    extras = [e for e in exceptions if e.type == ExceptionType.EXTRA]
    candidates = [(w.start_time, w.end_time) for w in windows] + [
        (e.start_time, e.end_time) for e in extras if e.start_time and e.end_time
    ]
    if not candidates:
        return  # sin ventanas: tratamos como always-on (igual que Node)

    if not any(s <= start_t and end_t <= e for s, e in candidates):
        raise ValidationError({"detail": "Esa hora esta fuera de tu horario disponible"})
