"""Compat: `send_notification` ahora solo envia correos directos (p.ej. desde
password reset). Para notificaciones de dominio usa `apps.notifications.dispatcher.notify`.
"""
from __future__ import annotations

import logging

from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


def send_notification(
    *,
    channel: str,
    to: str,
    subject: str | None = None,
    body: str,
    meta: dict | None = None,
) -> None:
    try:
        if channel == "EMAIL":
            send_mail(subject or "Manicuba", body, settings.DEFAULT_FROM_EMAIL, [to], fail_silently=False)
        else:
            logger.info("send_notification %s -> %s (logged)", channel, to)
    except Exception as exc:
        logger.exception("send_notification failed: %s", exc)
