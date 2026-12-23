"""Dispatcher central de notificaciones.

`notify(event_type, recipient, title, body, link, data)`:
1. Crea un `NotificationEvent` persistente.
2. Resuelve los canales habilitados por el `NotificationPreference` (o `DEFAULT_CHANNELS`).
3. Para cada canal crea un `NotificationDelivery` y lo encola en Celery.
4. Siempre emite por WebSocket al grupo del destinatario (si esta conectado).

Las notificaciones a `Client` solo soportan EMAIL / SMS / INAPP (pueden leerla via el
enlace publico de la solicitud). Las de `User` soportan todos los canales.
"""
from __future__ import annotations

import logging
from functools import partial
from typing import Any

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import connection, transaction

from apps.clients.models import Client
from apps.users.models import User

from .models import (
    DEFAULT_CHANNELS,
    Channel,
    DeliveryStatus,
    EventType,
    NotificationDelivery,
    NotificationEvent,
    NotificationPreference,
    RecipientKind,
)

logger = logging.getLogger(__name__)


def _resolve_channels(user: User | None, event_type: str) -> list[str]:
    """Canales habilitados para un user segun sus preferencias."""
    if user is None:
        return DEFAULT_CHANNELS.get(event_type, [Channel.EMAIL, Channel.INAPP])
    pref = NotificationPreference.objects.filter(user=user, event_type=event_type).first()
    if pref is None:
        return DEFAULT_CHANNELS.get(event_type, [Channel.INAPP])
    if not pref.enabled:
        return []
    return list(pref.channels) or DEFAULT_CHANNELS.get(event_type, [Channel.INAPP])


def _enqueue(delivery_id: int, schema: str) -> None:
    from .tasks import dispatch_delivery

    try:
        dispatch_delivery.delay(delivery_id, schema)
    except Exception as exc:
        # Broker caido: la entrega queda PENDING y no rompe la peticion.
        logger.warning("no se pudo encolar la entrega %s: %s", delivery_id, exc)


def _push_event_realtime(event: NotificationEvent) -> None:
    """Emite el evento por Channels al grupo del destinatario."""
    channel_layer = get_channel_layer()
    if channel_layer is None:
        return

    tenant_schema = connection.schema_name  # type: ignore[attr-defined]
    if event.recipient_user_id:
        group = f"user_{tenant_schema}_{event.recipient_user_id}"
    elif event.recipient_client_id:
        group = f"client_{tenant_schema}_{event.recipient_client_id}"
    else:
        return

    try:
        async_to_sync(channel_layer.group_send)(
            group,
            {
                "type": "notification.new",
                "payload": {
                    "id": event.id,
                    "eventType": event.event_type,
                    "title": event.title,
                    "body": event.body,
                    "link": event.link,
                    "data": event.data,
                    "createdAt": event.created_at.isoformat(),
                },
            },
        )
    except Exception as exc:
        logger.warning("WS push failed: %s", exc)


def notify(
    *,
    event_type: str,
    recipient_user: User | None = None,
    recipient_client: Client | None = None,
    title: str,
    body: str = "",
    link: str = "",
    data: dict[str, Any] | None = None,
) -> NotificationEvent:
    if not recipient_user and not recipient_client:
        raise ValueError("notify() requires recipient_user or recipient_client")
    assert event_type in EventType.values, f"event_type invalido: {event_type}"

    recipient_kind = RecipientKind.USER if recipient_user else RecipientKind.CLIENT
    event = NotificationEvent.objects.create(
        recipient_kind=recipient_kind,
        recipient_user=recipient_user,
        recipient_client=recipient_client,
        event_type=event_type,
        title=title,
        body=body,
        link=link,
        data=data or {},
    )

    channels = _resolve_channels(recipient_user, event_type)
    # Para clientas, limitar a canales que soportan destinatarios sin cuenta.
    if recipient_client:
        allowed_for_client = {Channel.EMAIL, Channel.SMS, Channel.INAPP}
        channels = [c for c in channels if c in allowed_for_client]
        if not channels:
            channels = [Channel.EMAIL] if recipient_client.email else [Channel.INAPP]

    # Crear deliveries + dispatch async por canal.

    for ch in channels:
        to = ""
        if ch == Channel.EMAIL:
            to = recipient_user.email if recipient_user else (recipient_client.email or "")
        elif ch == Channel.SMS:
            to = recipient_user.phone_e164 if recipient_user else (recipient_client.phone_e164 or "")
        elif ch == Channel.PUSH:
            to = f"user:{recipient_user.id}" if recipient_user else ""
        elif ch == Channel.INAPP:
            to = str(recipient_user.id if recipient_user else recipient_client.id)

        if ch in (Channel.EMAIL, Channel.SMS) and not to:
            # sin destino, skip
            NotificationDelivery.objects.create(
                event=event, channel=ch, status=DeliveryStatus.SKIPPED, error="missing-recipient"
            )
            continue

        delivery = NotificationDelivery.objects.create(event=event, channel=ch, to=to)
        if ch == Channel.INAPP:
            # No hace falta job: el ws push lo vera via realtime; marcar sent.
            delivery.status = DeliveryStatus.SENT
            from django.utils import timezone

            delivery.sent_at = timezone.now()
            delivery.save(update_fields=["status", "sent_at"])
        else:
            # Tras el commit: dentro de una transaccion abierta el worker no encontraria
            # la fila y el aviso se perderia.
            transaction.on_commit(partial(_enqueue, delivery.id, connection.schema_name))

    _push_event_realtime(event)
    return event
