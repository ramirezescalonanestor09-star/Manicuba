from __future__ import annotations

from django.db import models


class Service(models.Model):
    name = models.CharField(max_length=80)
    description = models.TextField(blank=True)
    duration_min = models.PositiveIntegerField()
    price_cup = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    price_mlc = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    price_usd = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    active = models.BooleanField(default=True)
    cover_image = models.ImageField(upload_to="services/", null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-active", "name"]
