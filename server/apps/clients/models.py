from __future__ import annotations

import secrets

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
    # Llave del enlace personal de la clienta ("Mis citas"). Sin contrasena: quien
    # tiene el enlace ve su historial; la manicuri puede renovarla si se pierde.
    access_token = models.CharField(max_length=64, unique=True, null=True, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [("phone_e164",)]
        ordering = ["full_name"]
        indexes = [models.Index(fields=["full_name"])]

    def ensure_access_token(self) -> str:
        if not self.access_token:
            self.access_token = secrets.token_urlsafe(24)
            self.save(update_fields=["access_token"])
        return self.access_token

    def rotate_access_token(self) -> str:
        self.access_token = secrets.token_urlsafe(24)
        self.save(update_fields=["access_token"])
        return self.access_token
