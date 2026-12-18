"""SMS adapter pluggable.

`SMS_DRIVER=noop` (default) solo loggea.
`SMS_DRIVER=cubacel` hace POST a `SMS_CUBACEL_API_URL` con bearer `SMS_CUBACEL_API_KEY`.
"""
from __future__ import annotations

import logging

import requests
from django.conf import settings

logger = logging.getLogger(__name__)


def send_sms(to: str, text: str) -> None:
    driver = getattr(settings, "SMS_DRIVER", "noop").lower()
    if driver == "cubacel":
        url = settings.SMS_CUBACEL_API_URL
        key = settings.SMS_CUBACEL_API_KEY
        if not url or not key:
            raise RuntimeError("SMS_CUBACEL_API_URL/KEY no configurados")
        r = requests.post(
            url,
            json={"to": to, "text": text},
            headers={"Authorization": f"Bearer {key}"},
            timeout=10,
        )
        if not r.ok:
            raise RuntimeError(f"Cubacel error {r.status_code}")
    else:
        logger.info("SMS noop -> %s: %s", to, text)
