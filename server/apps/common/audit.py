"""Utilidades para escribir al audit log sin ensuciar la logica de negocio.

`log_action(request, action, entity, entity_id, metadata)` extrae tenant/user
del request (si existen) y crea la fila del AuditLog. Falla en silencio:
auditar nunca debe romper la peticion del usuario.
"""
from __future__ import annotations

import logging
from typing import Any

from django.db import transaction

from apps.common.models import AuditLog

logger = logging.getLogger(__name__)


def log_action(
    *,
    tenant=None,
    user=None,
    action: str,
    entity: str,
    entity_id: str | int | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    try:
        with transaction.atomic():
            AuditLog.objects.create(
                tenant=tenant,
                user=user if user and user.is_authenticated else None,
                action=action,
                entity=entity,
                entity_id=str(entity_id) if entity_id is not None else "",
                metadata=metadata or {},
            )
    except Exception as exc:
        logger.warning("audit log failed: %s", exc)
