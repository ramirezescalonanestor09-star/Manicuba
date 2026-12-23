"""Consumer de Django Channels para el chat in-app.

Conexion: `/ws/chat/?publicToken=<token del hilo>` (clienta) o
`/ws/chat/?token=<jwt>&threadId=<id>` (manicuri). El salon sale del subdominio.

Protocolo (JSON):
  <- cliente: { type: "send-message", body }
  -> servidor: { type: "new-message", message: {...} }
"""
from __future__ import annotations

from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.utils import timezone
from django_tenants.utils import schema_context

from apps.common.ws import staff_user_id, tenant_for_scope

from .models import Message, MessageSenderType, MessageThread
from .serializers import MessageSerializer

MAX_BODY = 2000


class ChatConsumer(AsyncJsonWebsocketConsumer):
    thread_id: int | None = None
    from_type: str | None = None
    schema: str | None = None
    group: str | None = None

    async def connect(self):
        qs = parse_qs(self.scope.get("query_string", b"").decode())
        token = qs.get("token", [None])[0]
        public_token = qs.get("publicToken", [None])[0]
        tenant = await tenant_for_scope(self.scope)
        if not tenant:
            await self.close(code=4404)
            return
        self.schema = tenant.schema_name

        thread_id = None
        if public_token:
            thread_id = await self._thread_by_token(public_token)
            self.from_type = MessageSenderType.CLIENT
        elif await staff_user_id(token, tenant):
            raw = qs.get("threadId", [""])[0]
            thread_id = await self._thread_by_id(int(raw)) if raw.isdigit() else None
            self.from_type = MessageSenderType.MANICURI
        if not thread_id:
            await self.close(code=4401)
            return

        self.thread_id = thread_id
        # El salon va en el nombre del grupo: los ids de hilo se repiten entre salones.
        self.group = f"thread_{self.schema}_{thread_id}"
        await self.channel_layer.group_add(self.group, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        if self.group:
            await self.channel_layer.group_discard(self.group, self.channel_name)

    async def receive_json(self, content, **kwargs):
        if content.get("type") != "send-message" or not self.thread_id:
            return
        body = str(content.get("body") or "").strip()[:MAX_BODY]
        if not body:
            return
        payload = await self._create_message(body)
        await self.channel_layer.group_send(self.group, {"type": "chat.new_message", "payload": payload})

    async def chat_new_message(self, event):
        await self.send_json({"type": "new-message", "message": event["payload"]})

    # --- consultas, siempre dentro del esquema del salon --------------------------

    @database_sync_to_async
    def _thread_by_token(self, public_token: str) -> int | None:
        with schema_context(self.schema):
            t = MessageThread.objects.filter(public_token=public_token).only("id").first()
            return t.id if t else None

    @database_sync_to_async
    def _thread_by_id(self, thread_id: int) -> int | None:
        with schema_context(self.schema):
            return thread_id if MessageThread.objects.filter(pk=thread_id).exists() else None

    @database_sync_to_async
    def _create_message(self, body: str) -> dict:
        with schema_context(self.schema):
            msg = Message.objects.create(thread_id=self.thread_id, from_type=self.from_type, body=body)
            MessageThread.objects.filter(pk=self.thread_id).update(last_message_at=timezone.now())
            return MessageSerializer(msg).data
