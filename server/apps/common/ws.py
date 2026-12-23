"""Salon de una conexion WebSocket.

El middleware de django-tenants solo actua en HTTP: en un WebSocket nadie elige el
esquema, asi que cada consumer resuelve el salon por la cabecera Host y hace sus consultas
dentro de `schema_context`.
"""
from __future__ import annotations

from channels.db import database_sync_to_async
from django_tenants.utils import schema_context


def _host(scope) -> str:
    for name, value in scope.get("headers", []):
        if name == b"host":
            return value.decode("latin1").split(":")[0].lower()
    return ""


@database_sync_to_async
def tenant_for_scope(scope):
    """El salon (Tenant) del host de la conexion, o None si es el dominio principal."""
    from apps.tenants.models import Domain

    with schema_context("public"):
        domain = Domain.objects.select_related("tenant").filter(domain=_host(scope)).first()
    tenant = domain.tenant if domain else None
    return tenant if tenant and tenant.schema_name != "public" else None


@database_sync_to_async
def staff_user_id(token: str | None, tenant) -> int | None:
    """Id de la usuaria del JWT si pertenece a ese salon."""
    from rest_framework_simplejwt.tokens import AccessToken

    from apps.users.models import User

    if not token:
        return None
    try:
        user_id = int(AccessToken(token)["sub"])
    except Exception:
        return None
    with schema_context("public"):
        ok = User.objects.filter(pk=user_id, tenant_id=tenant.id, is_active=True).exists()
    return user_id if ok else None
