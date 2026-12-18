"""Calcula el slot de cita al aceptar una cotizacion (puro, testeable).

Reglas (paridad 1:1 con el Node):
- Si `requested_slot` esta al menos 1h en el futuro, se usa; si no, cae a `now + 1h`.
- La duracion viene del servicio asociado (`service_duration_min`); si no hay, 60min.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta


@dataclass(frozen=True)
class ComputedSlot:
    start: datetime
    end: datetime
    duration_min: int


def compute_appointment_slot(
    *,
    requested_slot: datetime | None,
    service_duration_min: int | None,
    now: datetime | None = None,
) -> ComputedSlot:
    now = now or datetime.now(UTC)
    duration = service_duration_min if service_duration_min else 60
    earliest = now + timedelta(hours=1)
    start = requested_slot if (requested_slot and requested_slot > earliest) else earliest
    end = start + timedelta(minutes=duration)
    return ComputedSlot(start=start, end=end, duration_min=duration)
