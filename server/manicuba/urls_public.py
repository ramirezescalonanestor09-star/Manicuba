"""URLs del schema publico: landing, registro, login global y health."""
from __future__ import annotations

from django.urls import include, path

from apps.common.views import HealthView

urlpatterns = [
    path("api/health/", HealthView.as_view(), name="health"),
    path("api/auth/", include("apps.users.urls_public")),
]
