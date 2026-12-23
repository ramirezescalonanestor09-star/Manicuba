"""Suscripcion e "invita a otra manicuri" (logica pura, sin base de datos)."""
from datetime import timedelta

from django.utils import timezone

from apps.tenants.models import Tenant


def test_status_trial_active_expired():
    now = timezone.now()
    assert Tenant(paid_until=now + timedelta(days=3)).subscription_status == "trial"
    assert Tenant(paid_until=now + timedelta(days=3), first_paid_at=now).subscription_status == "active"
    assert Tenant(paid_until=now - timedelta(days=1), first_paid_at=now).subscription_status == "expired"
    assert Tenant().subscription_status == "expired"


def test_extend_starts_from_today_when_expired(monkeypatch):
    t = Tenant(paid_until=timezone.now() - timedelta(days=40))
    monkeypatch.setattr(Tenant, "save", lambda self, **kw: None)
    t.extend_subscription(30)
    assert 29 <= (t.paid_until - timezone.now()).days <= 30


def test_extend_adds_on_top_of_remaining_days(monkeypatch):
    t = Tenant(paid_until=timezone.now() + timedelta(days=10))
    monkeypatch.setattr(Tenant, "save", lambda self, **kw: None)
    t.extend_subscription(30)
    assert 39 <= (t.paid_until - timezone.now()).days <= 40
