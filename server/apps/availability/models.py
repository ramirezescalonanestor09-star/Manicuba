from __future__ import annotations

from django.db import models


class AvailabilityWindow(models.Model):
    """Ventana recurrente (p.ej. lunes 09:00-18:00)."""

    day_of_week = models.PositiveSmallIntegerField()  # 0 = domingo
    start_time = models.TimeField()
    end_time = models.TimeField()

    class Meta:
        ordering = ["day_of_week", "start_time"]


class ExceptionType(models.TextChoices):
    BLOCKED = "BLOCKED"
    EXTRA = "EXTRA"


class AvailabilityException(models.Model):
    """Dia bloqueado o ventana extra para una fecha especifica."""

    date = models.DateField()
    start_time = models.TimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)
    type = models.CharField(max_length=10, choices=ExceptionType.choices)
    reason = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["date"]
        indexes = [models.Index(fields=["date"])]
