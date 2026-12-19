"""Tenant (manicuri) y Domain.

- Tenant es el modelo multi-tenant principal. Hereda de TenantMixin para que
  django-tenants cree y migre un schema de Postgres por cada instancia.
- Domain mapea subdominios (p.ej. `salon-demo.manicuba.app`) al tenant.
- Los schemas se crean con `python manage.py migrate_schemas`.
"""
from __future__ import annotations

import re

from django.db import models
from django_tenants.models import DomainMixin, TenantMixin

SLUG_REGEX = re.compile(r"^[a-z0-9][a-z0-9_-]{2,39}$")


class Currency(models.TextChoices):
    CUP = "CUP", "CUP"
    MLC = "MLC", "MLC"
    USD = "USD", "USD"


class BrandTheme(models.TextChoices):
    """Paletas de marca para la app de la clienta (los colores viven en web/lib/brand.ts)."""

    ROSA = "rosa", "Rosa"
    TURQUESA = "turquesa", "Turquesa"
    CORAL = "coral", "Coral"
    VIOLETA = "violeta", "Violeta"
    ESMERALDA = "esmeralda", "Esmeralda"
    VINO = "vino", "Vino"


class Tenant(TenantMixin):
    # schema_name viene de TenantMixin; aqui lo sincronizamos con slug.
    slug = models.SlugField(max_length=40, unique=True)
    business_name = models.CharField(max_length=80)
    owner_name = models.CharField(max_length=80)
    phone_e164 = models.CharField(max_length=20)
    email = models.EmailField(unique=True)
    default_currency = models.CharField(max_length=3, choices=Currency.choices, default=Currency.CUP)
    timezone = models.CharField(max_length=60, default="America/Havana")
    locale = models.CharField(max_length=10, default="es-CU")
    bio = models.TextField(blank=True)
    brand_theme = models.CharField(
        max_length=20, choices=BrandTheme.choices, default=BrandTheme.ROSA
    )
    cover_image = models.ImageField(upload_to="covers/", blank=True, null=True)
    loyalty_every = models.PositiveIntegerField(default=10)
    loyalty_discount = models.PositiveIntegerField(default=10)
    # App de la clienta: cada cuantos dias toca retoque, descuento de cumpleanos (0 = sin
    # descuento) y puntos que gana quien invita a una amiga que completa su primera cita.
    retouch_days = models.PositiveSmallIntegerField(default=21)
    birthday_discount = models.PositiveSmallIntegerField(default=10)
    referral_points = models.PositiveSmallIntegerField(default=2)
    rates_cup_per_usd = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    rates_mlc_per_usd = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    available_now_until = models.DateTimeField(null=True, blank=True)
    available_now_note = models.CharField(max_length=160, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # django-tenants nos permite auto-crear el schema al guardar.
    auto_create_schema = True
    auto_drop_schema = True

    class Meta:
        indexes = [models.Index(fields=["slug"])]

    def __str__(self) -> str:  # pragma: no cover - debug
        return f"{self.business_name} <{self.slug}>"

    def save(self, *args, **kwargs):
        # El schema_name debe coincidir con el slug para claridad.
        if not self.schema_name:
            self.schema_name = self.slug
        super().save(*args, **kwargs)

    @staticmethod
    def is_valid_slug(slug: str) -> bool:
        return bool(SLUG_REGEX.match(slug))


class Domain(DomainMixin):
    """Dominio/subdominio ligado a un tenant."""
