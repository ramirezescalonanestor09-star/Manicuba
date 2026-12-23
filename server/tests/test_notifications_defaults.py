"""Catalogo de notificaciones: cada EventType debe tener canales por defecto."""
from apps.notifications.models import DEFAULT_CHANNELS, EventType


def test_every_event_type_has_default_channels():
    for value, _ in EventType.choices:
        assert value in DEFAULT_CHANNELS, f"Falta DEFAULT_CHANNELS para {value}"
        assert DEFAULT_CHANNELS[value], f"Canales vacios para {value}"


def test_client_only_events_have_valid_channels():
    """Eventos destinados a clientas no deben requerir canales exclusivos de usuarios (PUSH)."""
    client_events = {
        EventType.QUOTE_RECEIVED,
        EventType.APPOINTMENT_CONFIRMED,
        EventType.APPOINTMENT_CANCELLED,
        EventType.APPOINTMENT_RESCHEDULED,
        EventType.UPCOMING_REMINDER_CLIENT,
    }
    for ev in client_events:
        allowed = {"EMAIL", "SMS", "INAPP"}
        for ch in DEFAULT_CHANNELS[ev]:
            assert ch in allowed, f"{ev} no deberia usar {ch} (clientas sin cuenta)"
