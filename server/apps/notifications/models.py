"""Modelos del sistema de notificaciones.

Separamos lo que ve el usuario (NotificationEvent) del log tecnico de envios por
canal (NotificationDelivery). Ademas guardamos las preferencias por usuario y las
suscripciones a push web.
"""
from __future__ import annotations

from django.db import models


class EventType(models.TextChoices):
    # Para la manicuri (operadora)
    NEW_REQUEST = "NEW_REQUEST", "Nueva solicitud"
    NEW_MESSAGE = "NEW_MESSAGE", "Nuevo mensaje"
    QUOTE_ACCEPTED = "QUOTE_ACCEPTED", "Cotizacion aceptada"
    QUOTE_REJECTED = "QUOTE_REJECTED", "Cotizacion rechazada"
    PAYMENT_RECORDED = "PAYMENT_RECORDED", "Pago registrado"
    UPCOMING_REMINDER_OPERATOR = "UPCOMING_REMINDER_OPERATOR", "Cita proxima (operadora)"

    # Para la clienta
    QUOTE_RECEIVED = "QUOTE_RECEIVED", "Recibiste una cotizacion"
    APPOINTMENT_CONFIRMED = "APPOINTMENT_CONFIRMED", "Cita confirmada"
    APPOINTMENT_CANCELLED = "APPOINTMENT_CANCELLED", "Cita cancelada"
    APPOINTMENT_RESCHEDULED = "APPOINTMENT_RESCHEDULED", "Cita reagendada"
    UPCOMING_REMINDER_CLIENT = "UPCOMING_REMINDER_CLIENT", "Recordatorio de cita"


class RecipientKind(models.TextChoices):
    USER = "USER", "Manicuri"
    CLIENT = "CLIENT", "Clienta"


class Channel(models.TextChoices):
    INAPP = "INAPP"
    EMAIL = "EMAIL"
    SMS = "SMS"
    PUSH = "PUSH"
    WHATSAPP = "WHATSAPP"
    TELEGRAM = "TELEGRAM"


# Canales por defecto si el usuario no toco preferencias.
# Clave: event_type. Valor: lista de Channel que se activan por defecto.
DEFAULT_CHANNELS: dict[str, list[str]] = {
    EventType.NEW_REQUEST: [Channel.INAPP, Channel.EMAIL, Channel.PUSH],
    EventType.NEW_MESSAGE: [Channel.INAPP, Channel.PUSH],
    EventType.QUOTE_ACCEPTED: [Channel.INAPP, Channel.EMAIL, Channel.PUSH],
    EventType.QUOTE_REJECTED: [Channel.INAPP, Channel.PUSH],
    EventType.PAYMENT_RECORDED: [Channel.INAPP],
    EventType.UPCOMING_REMINDER_OPERATOR: [Channel.INAPP, Channel.PUSH],
    EventType.QUOTE_RECEIVED: [Channel.EMAIL, Channel.INAPP],
    EventType.APPOINTMENT_CONFIRMED: [Channel.EMAIL, Channel.INAPP],
    EventType.APPOINTMENT_CANCELLED: [Channel.EMAIL, Channel.INAPP],
    EventType.APPOINTMENT_RESCHEDULED: [Channel.EMAIL, Channel.INAPP],
    EventType.UPCOMING_REMINDER_CLIENT: [Channel.EMAIL, Channel.INAPP],
}


class DeliveryStatus(models.TextChoices):
    PENDING = "PENDING"
    SENT = "SENT"
    FAILED = "FAILED"
    SKIPPED = "SKIPPED"


class NotificationEvent(models.Model):
    """Evento visible en el bell. Puede tener multiples deliveries."""

    recipient_kind = models.CharField(max_length=10, choices=RecipientKind.choices)
    recipient_user = models.ForeignKey(
        "users.User",
        on_delete=models.CASCADE,
        related_name="notifications",
        null=True,
        blank=True,
    )
    recipient_client = models.ForeignKey(
        "clients.Client",
        on_delete=models.CASCADE,
        related_name="notifications",
        null=True,
        blank=True,
    )
    event_type = models.CharField(max_length=40, choices=EventType.choices)
    title = models.CharField(max_length=140)
    body = models.CharField(max_length=500, blank=True)
    link = models.CharField(max_length=500, blank=True)
    data = models.JSONField(default=dict, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["recipient_user", "-created_at"]),
            models.Index(fields=["recipient_client", "-created_at"]),
            models.Index(fields=["event_type"]),
        ]

    def mark_read(self):
        from django.utils import timezone

        if not self.read_at:
            self.read_at = timezone.now()
            self.save(update_fields=["read_at"])


class NotificationDelivery(models.Model):
    """Log tecnico por canal; util para debug y evitar duplicados."""

    event = models.ForeignKey(
        NotificationEvent, on_delete=models.CASCADE, related_name="deliveries"
    )
    channel = models.CharField(max_length=10, choices=Channel.choices)
    to = models.CharField(max_length=200, blank=True)
    status = models.CharField(
        max_length=10, choices=DeliveryStatus.choices, default=DeliveryStatus.PENDING
    )
    error = models.CharField(max_length=500, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status"])]


class NotificationPreference(models.Model):
    """Preferencias por usuario y event_type. Si no hay fila, aplican DEFAULT_CHANNELS."""

    user = models.ForeignKey(
        "users.User", on_delete=models.CASCADE, related_name="notification_preferences"
    )
    event_type = models.CharField(max_length=40, choices=EventType.choices)
    channels = models.JSONField(default=list, blank=True)  # p.ej. ["INAPP","EMAIL","PUSH"]
    enabled = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [("user", "event_type")]


class PushSubscription(models.Model):
    """Suscripcion a Web Push (VAPID) por usuario + dispositivo."""

    user = models.ForeignKey(
        "users.User", on_delete=models.CASCADE, related_name="push_subscriptions"
    )
    endpoint = models.URLField(max_length=1024)
    p256dh = models.CharField(max_length=200)
    auth = models.CharField(max_length=200)
    user_agent = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = [("user", "endpoint")]
        indexes = [models.Index(fields=["user"])]
