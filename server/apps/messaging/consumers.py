"""Consumer de Django Channels para el chat in-app.

Protocolo (JSON):
  <- cliente: { type: "join-thread", threadId }
  <- cliente: { type: "send-message", body }
  -> servidor: { type: "new-message", message: {...} }
"""
from __future__ import annotations

from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.utils import timezone

from .models import Message, MessageSenderType, MessageThread
from .serializers import MessageSerializer


class ChatConsumer(AsyncJsonWebsocketConsumer):
    thread_id: int | None = None
    from_type: str | None = None

    async def connect(self):
        qs = parse_qs(self.scope.get("query_string", b"").decode())
        token = qs.get("token", [None])[0]
        public_token = qs.get("publicToken", [None])[0]
        thread = await self._resolve_thread(public_token, token)
        if not thread:
            await self.close(code=4401)
            return
        self.thread_id = thread.id
        self.from_type = MessageSenderType.CLIENT if public_token else MessageSenderType.MANICURI
        await self.channel_layer.group_add(f"thread_{thread.id}", self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        if self.thread_id:
            await self.channel_layer.group_discard(f"thread_{self.thread_id}", self.channel_name)

    async def receive_json(self, content, **kwargs):
        msg_type = content.get("type")
        if msg_type == "send-message":
            body = (content.get("body") or "").strip()
            if not body or not self.thread_id:
                return
            msg_payload = await self._create_message(self.thread_id, self.from_type, body)
            await self.channel_layer.group_send(
                f"thread_{self.thread_id}",
                {"type": "chat.new_message", "payload": msg_payload},
            )
        elif msg_type == "join-thread":
            # Reservado para futuro multi-thread; por ahora una conexion = un thread.
            pass

    async def chat_new_message(self, event):
        await self.send_json({"type": "new-message", "message": event["payload"]})

    # --- DB helpers (sync) wrapped ----------------------------------------

    @database_sync_to_async
    def _resolve_thread(self, public_token: str | None, jwt: str | None) -> MessageThread | None:
        if public_token:
            return MessageThread.objects.filter(public_token=public_token).first()
        # TODO: validar JWT + localizar thread por threadId del query string.
        return None

    @database_sync_to_async
    def _create_message(self, thread_id: int, from_type: str, body: str) -> dict:
        msg = Message.objects.create(thread_id=thread_id, from_type=from_type, body=body)
        MessageThread.objects.filter(pk=thread_id).update(last_message_at=timezone.now())
        return MessageSerializer(msg).data
