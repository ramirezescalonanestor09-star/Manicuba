"""URLs del schema publico: landing, registro, login global y health."""
from __future__ import annotations

from django.conf import settings
from django.urls import include, path, re_path
from django.views.static import serve

from apps.common.views import DetailedHealthView, HealthView

urlpatterns = [
    path("api/health/", HealthView.as_view(), name="health"),
    path("api/health/detailed/", DetailedHealthView.as_view(), name="health-detailed"),
    path("api/auth/", include("apps.users.urls_public")),
]

# En desarrollo (o con SERVE_MEDIA=1) Django sirve los archivos subidos; si no, nginx.
if settings.DEBUG or settings.SERVE_MEDIA:
    urlpatterns += [
        re_path(r"^media/(?P<path>.*)$", serve, {"document_root": settings.MEDIA_ROOT}),
    ]
