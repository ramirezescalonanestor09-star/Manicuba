"""Consumer realtime: push de eventos del bell al dashboard conectado."""
from __future__ import annotations

from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.db import connection
from rest_framework_simplejwt.tokens import AccessToken


class NotificationsConsumer(AsyncJsonWebsocketConsumer):
    """
    Conexion: `/ws/notifications/?token=<access_jwt>` (tenant por subdominio).
    Emite `{ type: "notification", payload: {...} }` al grupo `user_<schema>_<id>`.
    """

    group_name: str | None = None

    async def connect(self):
        qs = parse_qs(self.scope.get("query_string", b"").decode())
        token = qs.get("token", [None])[0]
        if not token:
            await self.close(code=4401)
            return
        user_id = await self._decode(token)
        if not user_id:
            await self.close(code=4401)
            return
        schema = connection.schema_name  # type: ignore[attr-defined]
        self.group_name = f"user_{schema}_{user_id}"
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        if self.group_name:
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def notification_new(self, event):
        await self.send_json({"type": "notification", "payload": event["payload"]})

    @database_sync_to_async
    def _decode(self, token: str) -> int | None:
        try:
            decoded = AccessToken(token)
            return int(decoded["sub"])
        except Exception:
            return None
