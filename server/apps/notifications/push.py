"""Envio de Web Push (VAPID). Soporta Safari 16.4+ (iOS PWA), Chrome, Firefox."""
from __future__ import annotations

import json
import logging

from django.conf import settings
from pywebpush import WebPushException, webpush

from .models import PushSubscription

logger = logging.getLogger(__name__)


def send_web_push(subscription: PushSubscription, payload: dict) -> None:
    """Puede lanzar excepciones (lo captura el caller)."""
    if not settings.VAPID_PRIVATE_KEY:
        raise RuntimeError("VAPID_PRIVATE_KEY no configurado")

    sub_info = {
        "endpoint": subscription.endpoint,
        "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
    }
    try:
        webpush(
            subscription_info=sub_info,
            data=json.dumps(payload),
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": f"mailto:{settings.VAPID_CLAIM_EMAIL}"},
            ttl=86400,
        )
    except WebPushException as exc:
        # 404/410 = la suscripcion murio (reinstall del app, cambio de device).
        status = getattr(exc.response, "status_code", None)
        if status in (404, 410):
            subscription.delete()
            logger.info("Push subscription %s removed (status=%s)", subscription.id, status)
        raise
