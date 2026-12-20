"""URLs del schema del tenant: todo lo que es propio de una manicuri."""
from __future__ import annotations

from django.conf import settings
from django.urls import include, path, re_path
from django.views.static import serve

from apps.common.views import HealthView

urlpatterns = [
    path("api/health/", HealthView.as_view()),
    path("api/auth/", include("apps.users.urls")),
    path("api/tenant/", include("apps.tenants.urls")),
    path("api/clients/", include("apps.clients.urls")),
    path("api/services/", include("apps.services.urls")),
    path("api/quote-templates/", include("apps.quote_templates.urls")),
    path("api/requests/", include("apps.requests.urls")),
    path("api/appointments/", include("apps.appointments.urls")),
    path("api/availability/", include("apps.availability.urls")),
    path("api/threads/", include("apps.messaging.urls")),
    path("api/gallery/", include("apps.gallery.urls")),
    path("api/cash/", include("apps.cash.urls")),
    path("api/notifications/", include("apps.notifications.urls")),
    path("api/", include("apps.engagement.urls")),
    path("api/public/", include("apps.requests.urls_public")),
]

# En desarrollo (o con SERVE_MEDIA=1) Django sirve los archivos subidos; si no, nginx.
if settings.DEBUG or settings.SERVE_MEDIA:
    urlpatterns += [
        re_path(r"^media/(?P<path>.*)$", serve, {"document_root": settings.MEDIA_ROOT}),
    ]
