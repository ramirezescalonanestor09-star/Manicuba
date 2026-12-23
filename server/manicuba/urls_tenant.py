"""URLs del schema del tenant: todo lo que es propio de una manicuri."""
from __future__ import annotations

from django.conf import settings
from django.conf.urls.static import static
from django.urls import include, path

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

# En desarrollo Django sirve los archivos subidos; en produccion lo hace nginx.
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
