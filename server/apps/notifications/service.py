"""Despacho centralizado de notificaciones."""
from __future__ import annotations

import logging

from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone

from .adapters.sms import send_sms
from .models import Notification, NotificationChannel, NotificationStatus

logger = logging.getLogger(__name__)


def send_notification(
    *,
    channel: str,
    to: str,
    subject: str | None = None,
    body: str,
    meta: dict | None = None,
) -> Notification:
    record = Notification.objects.create(
        channel=channel,
        to=to,
        payload={"subject": subject, "body": body, "meta": meta or {}},
    )
    try:
        if channel == NotificationChannel.EMAIL:
            send_mail(subject or "Manicuba", body, settings.DEFAULT_FROM_EMAIL, [to], fail_silently=False)
        elif channel == NotificationChannel.SMS:
            send_sms(to, body)
        else:
            logger.info("Notification %s -> %s (logged)", channel, to)
        record.status = NotificationStatus.SENT
        record.sent_at = timezone.now()
        record.save(update_fields=["status", "sent_at"])
    except Exception as exc:
        record.status = NotificationStatus.FAILED
        record.error = str(exc)[:500]
        record.save(update_fields=["status", "error"])
        logger.exception("notification failed")
    return record
