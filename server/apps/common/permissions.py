from __future__ import annotations

from django.db import connection
from rest_framework.permissions import BasePermission


class IsTenantUser(BasePermission):
    """Autenticado + el user del JWT pertenece al tenant del host.

    `django-tenants` fija `connection.tenant` por middleware segun el host.
    Rechazamos el acceso cross-tenant aunque el JWT sea valido.
    """

    message = "No perteneces a este salon"

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        tenant = getattr(connection, "tenant", None)
        if tenant is None or getattr(tenant, "schema_name", None) == "public":
            # En el schema public no hay tenant de negocio.
            return False
        return user.tenant_id == tenant.id
