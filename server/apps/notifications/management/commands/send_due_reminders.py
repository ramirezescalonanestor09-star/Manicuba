"""Recordatorios de citas sin Celery: pensado para un cron cada hora.

Recorre todos los salones y avisa de las citas que empiezan dentro de
`REMINDER_LEAD_MINUTES`. Cada cita se marca, asi que repetir el comando no duplica avisos;
si la cita cambia de hora, se vuelve a avisar.
"""
from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone
from django_tenants.utils import schema_context

from apps.notifications.tasks import send_appointment_reminder
from apps.tenants.models import Tenant


class Command(BaseCommand):
    help = "Envia los recordatorios de citas proximas de todos los salones."

    def handle(self, *args, **options):
        from apps.appointments.models import Appointment

        now = timezone.now()
        until = now + timedelta(minutes=settings.REMINDER_LEAD_MINUTES)
        total = 0
        for tenant in Tenant.objects.exclude(schema_name="public"):
            with schema_context(tenant.schema_name):
                due = Appointment.objects.filter(
                    status__in=["PENDING", "CONFIRMED"], start_at__gt=now, start_at__lte=until
                )
                for appt in due:
                    mark = f"sent:{appt.start_at.isoformat()}"
                    if appt.reminder_job_id == mark:
                        continue
                    try:
                        send_appointment_reminder(appt.id, tenant.schema_name)
                    except Exception as exc:  # un salon con problemas no frena a los demas
                        self.stderr.write(f"{tenant.slug} cita {appt.id}: {exc}")
                        continue
                    Appointment.objects.filter(pk=appt.pk).update(reminder_job_id=mark)
                    total += 1
        self.stdout.write(f"Recordatorios enviados: {total}")
