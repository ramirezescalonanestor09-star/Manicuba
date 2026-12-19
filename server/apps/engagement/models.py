"""Detalles que hacen agradable la app para la clienta: consejos y lista de espera."""
from __future__ import annotations

from django.db import models


class CareTip(models.Model):
    """Consejo de cuidado que la manicuri publica para sus clientas."""

    title = models.CharField(max_length=80)
    body = models.CharField(max_length=400)
    position = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position", "id"]


class WaitlistEntry(models.Model):
    """Clienta que quiere que le avisen si se libera un hueco."""

    client = models.OneToOneField(
        "clients.Client", on_delete=models.CASCADE, related_name="waitlist_entry"
    )
    note = models.CharField(max_length=160, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    # Hueco que se le ofrecio al cancelarse una cita.
    offered_start_at = models.DateTimeField(null=True, blank=True)
    offered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["created_at"]
