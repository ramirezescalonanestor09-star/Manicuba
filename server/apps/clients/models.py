from __future__ import annotations

from django.db import models


class Client(models.Model):
    full_name = models.CharField(max_length=120)
    phone_e164 = models.CharField(max_length=20, db_index=True)
    email = models.EmailField(blank=True)
    notes_private = models.TextField(blank=True)
    allergies = models.CharField(max_length=500, blank=True)
    preferences = models.CharField(max_length=500, blank=True)
    loyalty_points = models.PositiveIntegerField(default=0)
    birthday = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [("phone_e164",)]
        ordering = ["full_name"]
        indexes = [models.Index(fields=["full_name"])]
