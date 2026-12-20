"""Elige el salon de cada peticion.

Con dominio propio y comodin (`*.manicuba.app`) el salon sale del subdominio, como hace
django-tenants. En un hosting con una sola direccion (alwaysdata, pruebas) no hay
subdominios, asi que cuando el host no pertenece a ningun salon se busca, en este orden:

1. cabecera `X-Salon: <slug>` (la manda la web desde las paginas `/m/<slug>`);
2. la ruta `/api/public/tenants/<slug>/...`;
3. el prefijo `s<id>.` de los enlaces publicos (`/api/public/requests/s3.abc...`);
4. el salon del token de sesion (JWT). Aqui solo se usa para elegir el schema: la firma
   la valida DRF despues, e `IsTenantUser` comprueba que la usuaria sea de ese salon.
"""
from __future__ import annotations

import base64
import json
import re

from django.db import connection
from django_tenants.middleware.main import TenantMainMiddleware
from django_tenants.utils import get_public_schema_name, get_tenant_domain_model

from .models import Tenant

_SLUG_PATH = re.compile(r"^/api/public/tenants/([a-z0-9][a-z0-9_-]{2,39})/")
_TOKEN_PATH = re.compile(r"^/api/public/(?:requests|threads)/s(\d{1,9})\.")
_SLUG = re.compile(r"^[a-z0-9][a-z0-9_-]{2,39}$")


def token_prefix() -> str:
    """Prefijo de los enlaces publicos nuevos: permite encontrar el salon sin subdominio."""
    tenant_id = getattr(getattr(connection, "tenant", None), "id", None)
    return f"s{tenant_id}." if tenant_id else ""


def _jwt_tenant_id(request) -> int | None:
    header = request.META.get("HTTP_AUTHORIZATION", "")
    if not header.startswith("Bearer "):
        return None
    try:
        payload = header[7:].split(".")[1]
        payload += "=" * (-len(payload) % 4)
        return int(json.loads(base64.urlsafe_b64decode(payload)).get("tid") or 0) or None
    except (IndexError, ValueError, TypeError):
        return None


def _tenant_from_request(request) -> Tenant | None:
    tenants = Tenant.objects.exclude(schema_name=get_public_schema_name())
    slug = request.META.get("HTTP_X_SALON", "").strip().lower()
    if not _SLUG.match(slug):
        match = _SLUG_PATH.match(request.path_info)
        slug = match.group(1) if match else ""
    if slug:
        return tenants.filter(slug=slug).first()
    match = _TOKEN_PATH.match(request.path_info)
    tenant_id = int(match.group(1)) if match else _jwt_tenant_id(request)
    return tenants.filter(pk=tenant_id).first() if tenant_id else None


class SalonMiddleware(TenantMainMiddleware):
    def process_request(self, request):
        connection.set_schema_to_public()
        hostname = self.hostname_from_request(request)
        domain_model = get_tenant_domain_model()
        try:
            tenant = self.get_tenant(domain_model, hostname)
        except domain_model.DoesNotExist:
            tenant = None

        if tenant is None or tenant.schema_name == get_public_schema_name():
            tenant = _tenant_from_request(request) or tenant

        if tenant is None:
            # Host desconocido y sin pistas: rutas publicas (login, registro, salud).
            self.setup_url_routing(request, force_public=True)
            return
        tenant.domain_url = hostname
        request.tenant = tenant
        connection.set_tenant(tenant)
        self.setup_url_routing(request)
