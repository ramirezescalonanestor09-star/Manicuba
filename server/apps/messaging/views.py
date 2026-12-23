from __future__ import annotations

from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.images import process_upload
from apps.common.permissions import IsTenantUser

from .models import Message, MessageAttachment, MessageSenderType, MessageThread
from .serializers import MessageCreateSerializer, MessageSerializer, ThreadSerializer


class ThreadViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ThreadSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = MessageThread.objects.prefetch_related("messages", "client").all()

    @action(detail=True, methods=["post"], url_path="messages")
    def post_message(self, request, pk=None):
        thread = self.get_object()
        s = MessageCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        msg = Message.objects.create(
            thread=thread, from_type=MessageSenderType.MANICURI, body=s.validated_data["body"]
        )
        thread.last_message_at = timezone.now()
        thread.save(update_fields=["last_message_at"])
        return Response(MessageSerializer(msg).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="messages/attachments",
            parser_classes=[MultiPartParser, FormParser])
    def post_with_attachments(self, request, pk=None):
        thread = self.get_object()
        body = request.data.get("body", "")
        files = request.FILES.getlist("images")
        if not body and not files:
            return Response({"detail": "Mensaje o adjunto requerido"}, status=400)
        msg = Message.objects.create(
            thread=thread, from_type=MessageSenderType.MANICURI, body=body
        )
        for f in files[:5]:
            processed = process_upload(f.read(), filename_hint=f.name)
            MessageAttachment.objects.create(
                message=msg, image=processed.content, mime=processed.mime,
                width=processed.width, height=processed.height, size=processed.size,
            )
        thread.last_message_at = timezone.now()
        thread.save(update_fields=["last_message_at"])
        return Response(MessageSerializer(msg).data, status=status.HTTP_201_CREATED)


class PublicThreadMessagesView(APIView):
    """GET y POST sobre mensajes via publicToken (sin auth)."""

    permission_classes = [AllowAny]

    def get(self, request, token: str):
        thread = MessageThread.objects.filter(public_token=token).prefetch_related("messages").first()
        if not thread:
            return Response({"detail": "No encontrado"}, status=404)
        return Response(ThreadSerializer(thread).data)

    def post(self, request, token: str):
        thread = MessageThread.objects.filter(public_token=token).first()
        if not thread:
            return Response({"detail": "No encontrado"}, status=404)
        s = MessageCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        msg = Message.objects.create(
            thread=thread, from_type=MessageSenderType.CLIENT, body=s.validated_data["body"]
        )
        thread.last_message_at = timezone.now()
        thread.save(update_fields=["last_message_at"])
        return Response(MessageSerializer(msg).data, status=status.HTTP_201_CREATED)
