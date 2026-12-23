"""Tenant (manicuri) y Domain.

- Tenant es el modelo multi-tenant principal. Hereda de TenantMixin para que
  django-tenants cree y migre un schema de Postgres por cada instancia.
- Domain mapea subdominios (p.ej. `salon-demo.manicuba.app`) al tenant.
- Los schemas se crean con `python manage.py migrate_schemas`.
"""
from __future__ import annotations

import re
import secrets
from datetime import timedelta

from django.db import models
from django.utils import timezone as dj_tz
from django_tenants.models import DomainMixin, TenantMixin

# Dias gratis al registrarse y dias que gana quien invita a otra manicuri.
TRIAL_DAYS = 30
REFERRAL_BONUS_DAYS = 30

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
    # Preguntas frecuentes que la clienta ve en la app del salon: [{"q": ..., "a": ...}].
    faqs = models.JSONField(default=list, blank=True)
    # Cotizar sola las solicitudes de un servicio con precio fijo y sin fotos.
    auto_quote = models.BooleanField(default=False)
    # Horas minimas de aviso para que la clienta cancele o cambie su cita por su cuenta.
    cancel_hours = models.PositiveSmallIntegerField(default=12)
    available_now_until = models.DateTimeField(null=True, blank=True)
    available_now_note = models.CharField(max_length=160, blank=True)
    # Suscripcion: el acceso esta pagado (o en prueba) hasta `paid_until`. Los pagos se
    # anotan a mano con `manage.py record_payment` (transferencia, efectivo...).
    paid_until = models.DateTimeField(null=True, blank=True)
    first_paid_at = models.DateTimeField(null=True, blank=True)
    # "Invita a otra manicuri": la que invita gana un mes cuando la invitada paga por primera vez.
    referral_code = models.CharField(max_length=16, unique=True, null=True, blank=True)
    referred_by = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="referrals"
    )
    referral_rewarded_at = models.DateTimeField(null=True, blank=True)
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
        if not self.referral_code and self.schema_name != "public":
            self.referral_code = secrets.token_hex(4)
        if self._state.adding and self.paid_until is None and self.schema_name != "public":
            self.paid_until = dj_tz.now() + timedelta(days=TRIAL_DAYS)
        super().save(*args, **kwargs)

    def extend_subscription(self, days: int) -> None:
        """Suma dias a partir de hoy o del vencimiento actual, lo que quede mas lejos."""
        base = max(self.paid_until or dj_tz.now(), dj_tz.now())
        self.paid_until = base + timedelta(days=days)
        self.save(update_fields=["paid_until", "updated_at"])

    def record_payment(self, months: int = 1) -> Tenant | None:
        """Anota un pago. Devuelve la manicuri premiada si este pago activo su invitacion."""
        from django.db import transaction

        with transaction.atomic():
            me = Tenant.objects.select_for_update().get(pk=self.pk)
            me.extend_subscription(30 * months)
            rewarded = None
            if me.first_paid_at is None:
                me.first_paid_at = dj_tz.now()
                if me.referred_by_id and me.referral_rewarded_at is None:
                    rewarded = Tenant.objects.select_for_update().get(pk=me.referred_by_id)
                    rewarded.extend_subscription(REFERRAL_BONUS_DAYS)
                    me.referral_rewarded_at = dj_tz.now()
                me.save(update_fields=["first_paid_at", "referral_rewarded_at"])
        self.refresh_from_db()
        return rewarded

    @property
    def subscription_status(self) -> str:
        if self.paid_until and self.paid_until > dj_tz.now():
            return "active" if self.first_paid_at else "trial"
        return "expired"

    @staticmethod
    def is_valid_slug(slug: str) -> bool:
        return bool(SLUG_REGEX.match(slug))


class Domain(DomainMixin):
    """Dominio/subdominio ligado a un tenant."""
