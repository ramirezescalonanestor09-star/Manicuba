"""Tareas Celery de notificaciones (envios asincronos + recordatorios)."""
from __future__ import annotations

import logging
from datetime import datetime, timedelta

from celery import shared_task
from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone
from django_tenants.utils import schema_context

from .adapters.sms import send_sms
from .models import Channel, DeliveryStatus, NotificationDelivery, PushSubscription
from .push import send_web_push

logger = logging.getLogger(__name__)


def schedule_appointment_reminder(appointment_id: int, start_at: datetime) -> str | None:
    """Programa el recordatorio N minutos antes. Devuelve el task_id o None."""
    if settings.TASKS_SYNC:
        return None  # sin cola: los manda el cron con `manage.py send_due_reminders`
    lead_min = settings.REMINDER_LEAD_MINUTES
    eta = start_at - timedelta(minutes=lead_min)
    if eta <= timezone.now():
        return None
    from django.db import connection

    schema = connection.schema_name  # type: ignore[attr-defined]
    try:
        result = send_appointment_reminder.apply_async(args=[appointment_id, schema], eta=eta)
    except Exception as exc:
        logger.warning("no se pudo programar el recordatorio de la cita %s: %s", appointment_id, exc)
        return None
    return result.id


@shared_task(name="apps.notifications.send_appointment_reminder")
def send_appointment_reminder(appointment_id: int, schema_name: str) -> None:
    """Dispara notificaciones 24h antes de la cita a clienta y manicuri."""
    with schema_context(schema_name):
        from apps.appointments.models import Appointment

        from .dispatcher import notify
        from .models import EventType

        appt = (
            Appointment.objects.select_related("client", "service").filter(id=appointment_id).first()
        )
        if not appt or appt.status in ("CANCELLED", "COMPLETED"):
            return

        when = appt.start_at.strftime("%A %d/%m/%Y a las %H:%M")
        service = f" ({appt.service.name})" if appt.service_id else ""

        # Clienta
        notify(
            event_type=EventType.UPCOMING_REMINDER_CLIENT,
            recipient_client=appt.client,
            title="Recordatorio de tu cita",
            body=f"Tu cita es {when}{service}.",
            link=f"{settings.WEB_PUBLIC_URL}/r/{appt.request.public_token}" if appt.request_id else "",
            data={"appointmentId": appt.id},
        )

        # Operadora (todas las usuarias OWNER/STAFF del tenant)
        from apps.users.models import User

        for user in User.objects.filter(tenant_id=_tenant_id_for_schema(schema_name)):
            notify(
                event_type=EventType.UPCOMING_REMINDER_OPERATOR,
                recipient_user=user,
                title="Cita manana",
                body=f"{appt.client.full_name} · {when}{service}",
                link=f"{settings.WEB_PUBLIC_URL}/agenda/{appt.id}",
                data={"appointmentId": appt.id},
            )


def _tenant_id_for_schema(schema: str) -> int | None:

    from apps.tenants.models import Tenant

    with schema_context("public"):
        t = Tenant.objects.filter(schema_name=schema).first()
    return t.id if t else None


@shared_task(
    name="apps.notifications.dispatch_delivery",
    autoretry_for=(Exception,),
    retry_backoff=30,
    retry_backoff_max=600,
    max_retries=3,
    acks_late=True,
)
def dispatch_delivery(delivery_id: int, schema_name: str) -> None:
    """Toma un `NotificationDelivery` PENDING y lo envia por su canal."""
    with schema_context(schema_name):
        delivery = (
            NotificationDelivery.objects.select_related("event", "event__recipient_user")
            .filter(id=delivery_id)
            .first()
        )
        if not delivery or delivery.status != DeliveryStatus.PENDING:
            return
        event = delivery.event
        try:
            if delivery.channel == Channel.EMAIL:
                send_mail(
                    event.title,
                    f"{event.body}\n\n{event.link}" if event.link else event.body,
                    settings.DEFAULT_FROM_EMAIL,
                    [delivery.to],
                    fail_silently=False,
                )
            elif delivery.channel == Channel.SMS:
                send_sms(delivery.to, f"{event.title}: {event.body[:140]}")
            elif delivery.channel == Channel.PUSH:
                user = event.recipient_user
                if not user:
                    delivery.status = DeliveryStatus.SKIPPED
                    delivery.error = "push-no-user"
                    delivery.save()
                    return
                subs = list(PushSubscription.objects.filter(user=user))
                if not subs:
                    delivery.status = DeliveryStatus.SKIPPED
                    delivery.error = "no-subscriptions"
                    delivery.save()
                    return
                payload = {
                    "title": event.title,
                    "body": event.body,
                    "url": event.link or "/",
                    "eventType": event.event_type,
                    "data": event.data,
                    "badge": event.__class__.objects.filter(
                        recipient_user=user, read_at__isnull=True
                    ).count(),
                }
                last_err = None
                for sub in subs:
                    try:
                        send_web_push(sub, payload)
                    except Exception as exc:
                        last_err = str(exc)[:200]
                        logger.warning("push failed: %s", exc)
                if last_err and not PushSubscription.objects.filter(user=user).exists():
                    raise RuntimeError(last_err)
            else:
                # INAPP ya se marco en el dispatcher; otros canales son placeholder.
                delivery.status = DeliveryStatus.SKIPPED
                delivery.error = "channel-not-supported"
                delivery.save()
                return

            delivery.status = DeliveryStatus.SENT
            delivery.sent_at = timezone.now()
            delivery.save(update_fields=["status", "sent_at"])
        except Exception as exc:
            delivery.status = DeliveryStatus.FAILED
            delivery.error = str(exc)[:500]
            delivery.save(update_fields=["status", "error"])
            raise
