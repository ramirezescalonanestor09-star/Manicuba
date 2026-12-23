"""Consumer realtime: push de eventos de la campana al panel conectado."""
from __future__ import annotations

from urllib.parse import parse_qs

from channels.generic.websocket import AsyncJsonWebsocketConsumer

from apps.common.ws import staff_user_id, tenant_for_scope


class NotificationsConsumer(AsyncJsonWebsocketConsumer):
    """
    Conexion: `/ws/notifications/?token=<access_jwt>` (salon por subdominio).
    Emite `{ type: "notification", payload: {...} }` al grupo `user_<schema>_<id>`,
    el mismo nombre que usa el despachador de avisos.
    """

    group_name: str | None = None

    async def connect(self):
        qs = parse_qs(self.scope.get("query_string", b"").decode())
        tenant = await tenant_for_scope(self.scope)
        user_id = await staff_user_id(qs.get("token", [None])[0], tenant) if tenant else None
        if not user_id:
            await self.close(code=4401)
            return
        self.group_name = f"user_{tenant.schema_name}_{user_id}"
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        if self.group_name:
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def notification_new(self, event):
        await self.send_json({"type": "notification", "payload": event["payload"]})
