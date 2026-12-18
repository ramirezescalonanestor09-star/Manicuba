"""URLs del schema publico: landing, registro, login global y health."""
from __future__ import annotations

from django.urls import include, path

from apps.common.views import DetailedHealthView, HealthView

urlpatterns = [
    path("api/health/", HealthView.as_view(), name="health"),
    path("api/health/detailed/", DetailedHealthView.as_view(), name="health-detailed"),
    path("api/auth/", include("apps.users.urls_public")),
]
