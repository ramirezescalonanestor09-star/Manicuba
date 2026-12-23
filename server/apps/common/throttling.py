"""Limites de peticiones contados por salon.

En Cuba muchos telefonos salen a internet por la misma direccion (red movil, wifi del
barrio). Si el limite se contara solo por direccion, las clientas de un salon bloquearian
a las de otro; por eso la cuenta se lleva por salon y direccion.
"""
from __future__ import annotations

from django.db import connection
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle


def _salon() -> str:
    return getattr(connection, "schema_name", "public")


class SalonScopedRateThrottle(ScopedRateThrottle):
    def get_cache_key(self, request, view):
        key = super().get_cache_key(request, view)
        return f"{key}:{_salon()}" if key else key


class SalonAnonRateThrottle(AnonRateThrottle):
    def get_cache_key(self, request, view):
        key = super().get_cache_key(request, view)
        return f"{key}:{_salon()}" if key else key
