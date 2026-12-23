from __future__ import annotations

from django.db import models


class AppointmentStatus(models.TextChoices):
    PENDING = "PENDING"
    CONFIRMED = "CONFIRMED"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    NO_SHOW = "NO_SHOW"


class PaymentMethod(models.TextChoices):
    CASH = "CASH"
    TRANSFER = "TRANSFER"
    CARD = "CARD"
    MLC_CARD = "MLC_CARD"
    ZELLE = "ZELLE"
    OTHER = "OTHER"


class Currency(models.TextChoices):
    CUP = "CUP"
    MLC = "MLC"
    USD = "USD"


class Appointment(models.Model):
    client = models.ForeignKey("clients.Client", on_delete=models.CASCADE, related_name="appointments")
    service = models.ForeignKey(
        "services.Service", on_delete=models.SET_NULL, null=True, blank=True, related_name="appointments"
    )
    request = models.OneToOneField(
        "requests.ServiceRequest",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="appointment",
    )
    start_at = models.DateTimeField()
    end_at = models.DateTimeField()
    status = models.CharField(max_length=10, choices=AppointmentStatus.choices, default=AppointmentStatus.PENDING)
    price_final = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    currency = models.CharField(max_length=3, choices=Currency.choices, null=True, blank=True)
    amount_paid = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    tip_amount = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    payment_method = models.CharField(max_length=10, choices=PaymentMethod.choices, null=True, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)
    # Foto del resultado: la clienta la ve en su "diario de unas".
    result_photo = models.ImageField(upload_to="results/", null=True, blank=True)
    # La clienta toco "Confirmo que voy".
    client_confirmed_at = models.DateTimeField(null=True, blank=True)
    reminder_job_id = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["start_at"]
        indexes = [models.Index(fields=["start_at"])]
