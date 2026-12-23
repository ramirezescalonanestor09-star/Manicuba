"""Signals: traducen mutaciones del dominio en eventos de notificacion."""
from __future__ import annotations

from django.conf import settings
from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.appointments.models import Appointment
from apps.messaging.models import Message, MessageSenderType
from apps.requests.models import Quote, ServiceRequest
from apps.users.models import User

from .dispatcher import notify
from .models import EventType


def _web_url() -> str:
    return getattr(settings, "WEB_PUBLIC_URL", "")


@receiver(post_save, sender=ServiceRequest)
def on_request_created(sender, instance: ServiceRequest, created: bool, **kwargs):
    if not created:
        return
    # Notifica a todas las operadoras del tenant (normalmente 1 OWNER).
    for user in User.objects.filter(tenant_id=_tenant_id_from_schema()):
        notify(
            event_type=EventType.NEW_REQUEST,
            recipient_user=user,
            title=f"Nueva solicitud de {instance.client.full_name}",
            body=(instance.description or "")[:160],
            link=f"{_web_url()}/solicitudes/{instance.id}",
            data={"requestId": instance.id, "clientId": instance.client_id},
        )


@receiver(post_save, sender=Message)
def on_message_created(sender, instance: Message, created: bool, **kwargs):
    if not created:
        return
    thread = instance.thread
    client = thread.client
    if instance.from_type == MessageSenderType.CLIENT:
        # notificar a operadoras
        for user in User.objects.filter(tenant_id=_tenant_id_from_schema()):
            notify(
                event_type=EventType.NEW_MESSAGE,
                recipient_user=user,
                title=f"Mensaje de {client.full_name}",
                body=instance.body[:160],
                link=(
                    f"{_web_url()}/solicitudes/{thread.request_id}"
                    if thread.request_id
                    else f"{_web_url()}/clientas/{client.id}"
                ),
                data={"threadId": thread.id, "messageId": instance.id},
            )
    elif instance.from_type == MessageSenderType.MANICURI:
        # notificar a la clienta
        notify(
            event_type=EventType.NEW_MESSAGE,
            recipient_client=client,
            title="Tienes un mensaje nuevo",
            body=instance.body[:160],
            link=f"{_web_url()}/r/{_thread_public_token(thread)}",
            data={"threadId": thread.id, "messageId": instance.id},
        )


@receiver(post_save, sender=Quote)
def on_quote_changed(sender, instance: Quote, created: bool, **kwargs):
    req = instance.request
    if created:
        # Cotizacion enviada: notificar a la clienta.
        notify(
            event_type=EventType.QUOTE_RECEIVED,
            recipient_client=req.client,
            title="Te enviaron una cotizacion",
            body=f"Total: {instance.amount} {instance.currency}",
            link=f"{_web_url()}/r/{req.public_token}",
            data={"requestId": req.id, "amount": str(instance.amount)},
        )
        return

    if instance.accepted_at and not getattr(instance, "_accepted_notified", False):
        for user in User.objects.filter(tenant_id=_tenant_id_from_schema()):
            notify(
                event_type=EventType.QUOTE_ACCEPTED,
                recipient_user=user,
                title=f"{req.client.full_name} acepto la cotizacion",
                body=f"Total: {instance.amount} {instance.currency}",
                link=f"{_web_url()}/solicitudes/{req.id}",
                data={"requestId": req.id},
            )
        instance._accepted_notified = True  # evita doble envio en save() sucesivos
    elif instance.rejected_at and not getattr(instance, "_rejected_notified", False):
        for user in User.objects.filter(tenant_id=_tenant_id_from_schema()):
            notify(
                event_type=EventType.QUOTE_REJECTED,
                recipient_user=user,
                title=f"{req.client.full_name} rechazo la cotizacion",
                body="Puedes seguir conversando por chat.",
                link=f"{_web_url()}/solicitudes/{req.id}",
                data={"requestId": req.id},
            )
        instance._rejected_notified = True


@receiver(post_save, sender=Appointment)
def on_appointment_changed(sender, instance: Appointment, created: bool, **kwargs):
    client = instance.client
    when = when_text(instance.start_at)
    link_client = (
        f"{_web_url()}/r/{instance.request.public_token}" if instance.request_id else _web_url()
    )

    if created and instance.status == "CONFIRMED":
        notify(
            event_type=EventType.APPOINTMENT_CONFIRMED,
            recipient_client=client,
            title="Cita confirmada",
            body=f"Nos vemos {when}.",
            link=link_client,
            data={"appointmentId": instance.id},
        )
        return

    if not created and instance.status == "CANCELLED":
        notify(
            event_type=EventType.APPOINTMENT_CANCELLED,
            recipient_client=client,
            title="Cita cancelada",
            body=f"Tu cita del {when} fue cancelada.",
            link=link_client,
            data={"appointmentId": instance.id},
        )


_DAYS = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"]


def when_text(dt) -> str:
    """Fecha de una cita en hora del salon y en espanol: 'jueves 24/12 a las 2:30 p.m.'"""
    from django.utils import timezone

    local = timezone.localtime(dt)
    hour = local.hour % 12 or 12
    return (
        f"{_DAYS[local.weekday()]} {local.day}/{local.month} a las "
        f"{hour}:{local.minute:02d} {'a.m.' if local.hour < 12 else 'p.m.'}"
    )


def notify_staff(event_type, title: str, body: str, link: str, data: dict | None = None) -> None:
    """Aviso a todas las usuarias del salon actual."""
    for user in User.objects.filter(tenant_id=_tenant_id_from_schema()):
        notify(
            event_type=event_type, recipient_user=user,
            title=title, body=body, link=link, data=data or {},
        )


def _tenant_id_from_schema() -> int | None:
    from django.db import connection
    from django_tenants.utils import schema_context

    from apps.tenants.models import Tenant

    schema = connection.schema_name  # type: ignore[attr-defined]
    if schema == "public":
        return None
    with schema_context("public"):
        t = Tenant.objects.filter(schema_name=schema).first()
    return t.id if t else None


def _thread_public_token(thread) -> str:
    return getattr(thread, "public_token", "")
