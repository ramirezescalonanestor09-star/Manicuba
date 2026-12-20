from __future__ import annotations

import secrets

from django.db import models


class RequestStatus(models.TextChoices):
    NEW = "NEW"
    REVIEWING = "REVIEWING"
    QUOTED = "QUOTED"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    EXPIRED = "EXPIRED"


class Currency(models.TextChoices):
    CUP = "CUP"
    MLC = "MLC"
    USD = "USD"


class NotificationChannel(models.TextChoices):
    EMAIL = "EMAIL"
    SMS = "SMS"
    WHATSAPP = "WHATSAPP"
    TELEGRAM = "TELEGRAM"
    INAPP = "INAPP"


def _public_token() -> str:
    from apps.tenants.middleware import token_prefix

    return token_prefix() + secrets.token_urlsafe(18)


class ServiceRequest(models.Model):
    client = models.ForeignKey("clients.Client", on_delete=models.CASCADE, related_name="requests")
    service = models.ForeignKey(
        "services.Service", on_delete=models.SET_NULL, null=True, blank=True, related_name="requests"
    )
    public_token = models.CharField(max_length=40, unique=True, default=_public_token)
    description = models.TextField()
    allergies_note = models.CharField(max_length=500, blank=True)
    budget_estimate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    preferred_currency = models.CharField(max_length=3, choices=Currency.choices, null=True, blank=True)
    preferred_channel = models.CharField(
        max_length=10, choices=NotificationChannel.choices, null=True, blank=True
    )
    requested_slot = models.DateTimeField(null=True, blank=True)
    # "Quiero este": diseno del portafolio que la clienta eligio como referencia.
    inspiration = models.ForeignKey(
        "gallery.GalleryItem", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    status = models.CharField(max_length=10, choices=RequestStatus.choices, default=RequestStatus.NEW)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status"])]


class RequestImage(models.Model):
    request = models.ForeignKey(ServiceRequest, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to="requests/")
    mime = models.CharField(max_length=40, default="image/webp")
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    size = models.PositiveIntegerField(null=True, blank=True)
    annotation = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Quote(models.Model):
    request = models.OneToOneField(ServiceRequest, on_delete=models.CASCADE, related_name="quote")
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3, choices=Currency.choices)
    message = models.TextField(blank=True)
    valid_until = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    rejected_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
