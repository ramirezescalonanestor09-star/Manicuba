"""Crea un tenant `salon-demo` con servicios, horarios y usuaria OWNER."""
from __future__ import annotations

from datetime import time

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction
from django_tenants.utils import schema_context

from apps.appointments.models import Appointment  # noqa: F401
from apps.availability.models import AvailabilityWindow
from apps.services.models import Service
from apps.tenants.models import Domain, Tenant
from apps.users.models import User


class Command(BaseCommand):
    help = "Crea el tenant demo (salon-demo) con datos de ejemplo."

    def handle(self, *args, **options):
        slug = "salon-demo"
        if Tenant.objects.filter(slug=slug).exists():
            self.stdout.write(self.style.WARNING(f"Tenant {slug} ya existe"))
            return

        with transaction.atomic():
            tenant = Tenant.objects.create(
                schema_name=slug,
                slug=slug,
                business_name="Salón Demo",
                owner_name="Yamila Pérez",
                phone_e164="+5355551234",
                email="demo@manicuba.app",
                default_currency="CUP",
                timezone="America/Havana",
                bio="Manicuri profesional con 5 años de experiencia.",
            )
            host = settings.WEB_PUBLIC_URL.split("://")[-1].split(":")[0]
            if host.startswith("lvh.me"):
                host = "lvh.me"
            Domain.objects.create(domain=f"{slug}.{host}", tenant=tenant, is_primary=True)

            user = User.objects.create_user(
                email="demo@manicuba.app",
                password="manicuba123",
                name="Yamila Pérez",
                phone_e164="+5355551234",
                role="OWNER",
                tenant=tenant,
            )

        # Datos especificos del tenant (en su schema).
        with schema_context(slug):
            Service.objects.create(name="Manicure clásico", duration_min=45,
                                   price_cup=1500, price_mlc=8, price_usd=10)
            Service.objects.create(name="Diseño personalizado", duration_min=90,
                                   price_cup=3500, price_mlc=18, price_usd=22,
                                   description="Trae tu inspiración y la hacemos realidad.")
            Service.objects.create(name="Acrílicas + arte", duration_min=150,
                                   price_cup=6000, price_mlc=30, price_usd=35)
            for dow in range(1, 6):
                AvailabilityWindow.objects.create(
                    day_of_week=dow, start_time=time(9, 0), end_time=time(18, 0)
                )
            AvailabilityWindow.objects.create(day_of_week=6, start_time=time(10, 0), end_time=time(14, 0))

        self.stdout.write(self.style.SUCCESS(
            f"Tenant creado: {slug}\n"
            f"  URL pública: {settings.WEB_PUBLIC_URL.replace('lvh.me', slug + '.lvh.me')}\n"
            f"  Login dashboard: demo@manicuba.app / manicuba123\n"
            f"  User id: {user.id}"
        ))
