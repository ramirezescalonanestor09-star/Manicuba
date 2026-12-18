"""Tareas Celery (recordatorios 24h antes)."""
from __future__ import annotations

from datetime import datetime, timedelta

from celery import shared_task
from django.conf import settings
from django.utils import timezone

from .service import send_notification


def schedule_appointment_reminder(appointment_id: int, start_at: datetime) -> str | None:
    """Programa el recordatorio N minutos antes. Devuelve el task_id, o None si ya es tarde."""
    lead_min = settings.REMINDER_LEAD_MINUTES
    now = timezone.now()
    eta = start_at - timedelta(minutes=lead_min)
    if eta <= now:
        return None
    result = send_appointment_reminder.apply_async(args=[appointment_id], eta=eta)
    return result.id


@shared_task(name="apps.notifications.send_appointment_reminder")
def send_appointment_reminder(appointment_id: int) -> None:
    from apps.appointments.models import Appointment

    appt = (
        Appointment.objects.select_related("client", "service").filter(id=appointment_id).first()
    )
    if not appt or appt.status in ("CANCELLED", "COMPLETED"):
        return

    when = appt.start_at.strftime("%A %d/%m/%Y a las %H:%M")
    body = (
        f"Recordatorio: tu cita es {when}."
        + (f" Servicio: {appt.service.name}." if appt.service_id else "")
        + " Si no puedes, responde para reagendar."
    )
    if appt.client.email:
        send_notification(channel="EMAIL", to=appt.client.email,
                          subject="Recordatorio de cita", body=body)
