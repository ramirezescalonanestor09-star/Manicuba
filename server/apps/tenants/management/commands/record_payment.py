"""Anota el pago de una suscripcion: `manage.py record_payment <slug> [--months N]`."""
from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError

from apps.tenants.models import Tenant


class Command(BaseCommand):
    help = "Extiende la suscripción de un salón y premia a quien lo invitó en su primer pago."

    def add_arguments(self, parser):
        parser.add_argument("slug")
        parser.add_argument("--months", type=int, default=1)

    def handle(self, *args, slug: str, months: int, **options):
        if months < 1:
            raise CommandError("--months debe ser 1 o más")
        tenant = Tenant.objects.filter(slug=slug).first()
        if tenant is None:
            raise CommandError(f"No existe el salón '{slug}'")
        rewarded = tenant.record_payment(months)
        self.stdout.write(f"{tenant.business_name}: pagado hasta {tenant.paid_until:%Y-%m-%d}")
        if rewarded:
            self.stdout.write(
                f"Premio por invitación: {rewarded.business_name} gana un mes, "
                f"hasta {rewarded.paid_until:%Y-%m-%d}"
            )
