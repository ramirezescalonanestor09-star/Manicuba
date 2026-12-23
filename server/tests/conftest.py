"""Salon de prueba con su propio esquema, creado una vez por sesion de pytest."""
from __future__ import annotations

import pytest
from django.core.cache import cache
from django.db import connection


def _make_salon(slug: str):
    from apps.tenants.models import Domain, Tenant
    from apps.users.models import User
    from apps.users.views import _starter_content, _starter_schedule

    tenant = Tenant.objects.create(
        schema_name=slug, slug=slug, business_name=f"Salon {slug}", owner_name="Ana",
        phone_e164="+5350000000", email=f"{slug}@example.com",
    )
    Domain.objects.create(domain=f"{slug}.localhost", tenant=tenant, is_primary=True)
    user = User.objects.create_user(
        email=f"{slug}@example.com", password="clave-de-prueba", tenant=tenant, role="OWNER",
        name="Ana",
    )
    _starter_schedule(tenant)
    _starter_content(tenant)
    return tenant, user


@pytest.fixture(scope="session")
def salons(django_db_setup, django_db_blocker):
    with django_db_blocker.unblock():
        connection.set_schema_to_public()
        a = _make_salon("pruebaa")
        b = _make_salon("pruebab")
        connection.set_schema_to_public()
    return {"a": a, "b": b}


@pytest.fixture
def salon(salons, db):
    """Salon A activo en la conexion, limpio de limites de peticiones."""
    cache.clear()
    tenant, _ = salons["a"]
    connection.set_tenant(tenant)
    yield tenant
    connection.set_schema_to_public()


@pytest.fixture
def owner(salons):
    return salons["a"][1]
