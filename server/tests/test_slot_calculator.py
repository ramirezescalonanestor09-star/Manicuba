from datetime import UTC, datetime, timedelta

from apps.appointments.slot_calculator import compute_appointment_slot

NOW = datetime(2030, 1, 1, 10, 0, tzinfo=UTC)


def test_uses_requested_when_at_least_1h_in_future():
    requested = datetime(2030, 1, 2, 15, 0, tzinfo=UTC)
    slot = compute_appointment_slot(requested_slot=requested, service_duration_min=90, now=NOW)
    assert slot.start == requested
    assert slot.end - slot.start == timedelta(minutes=90)
    assert slot.duration_min == 90


def test_falls_back_to_now_plus_1h_when_none():
    slot = compute_appointment_slot(requested_slot=None, service_duration_min=None, now=NOW)
    assert slot.start == NOW + timedelta(hours=1)
    assert slot.duration_min == 60


def test_falls_back_when_in_past():
    past = datetime(2029, 12, 31, 8, 0, tzinfo=UTC)
    slot = compute_appointment_slot(requested_slot=past, service_duration_min=45, now=NOW)
    assert slot.start == NOW + timedelta(hours=1)
    assert slot.duration_min == 45


def test_falls_back_when_too_soon():
    too_soon = datetime(2030, 1, 1, 10, 30, tzinfo=UTC)
    slot = compute_appointment_slot(requested_slot=too_soon, service_duration_min=30, now=NOW)
    assert slot.start == NOW + timedelta(hours=1)
