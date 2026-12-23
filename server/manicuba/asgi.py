"""ASGI: HTTP + WebSocket (Channels) con routing tenant-aware."""
from __future__ import annotations

import os

from channels.routing import ProtocolTypeRouter, URLRouter
from channels.security.websocket import AllowedHostsOriginValidator
from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "manicuba.settings.dev")

django_asgi_app = get_asgi_application()

from apps.messaging.routing import websocket_urlpatterns as messaging_ws  # noqa: E402
from apps.notifications.routing import websocket_urlpatterns as notif_ws  # noqa: E402

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        # Solo paginas servidas desde nuestros dominios pueden abrir el WebSocket.
        "websocket": AllowedHostsOriginValidator(URLRouter(messaging_ws + notif_ws)),
    }
)
