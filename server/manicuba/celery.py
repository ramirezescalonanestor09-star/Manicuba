"""Entry-point de Celery para Manicuba."""
from __future__ import annotations

import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "manicuba.settings.dev")

app = Celery("manicuba")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()
