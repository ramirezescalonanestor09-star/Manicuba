from __future__ import annotations

from django.conf import settings
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.permissions import IsTenantUser

from .models import (
    DEFAULT_CHANNELS,
    EventType,
    NotificationEvent,
    NotificationPreference,
    PushSubscription,
)
from .serializers import (
    NotificationEventSerializer,
    NotificationPreferenceSerializer,
    PushSubscribePayload,
    PushSubscriptionSerializer,
)


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    """Bell: lista + marcar leido + contador de no-leidas."""

    serializer_class = NotificationEventSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]

    def get_queryset(self):
        qs = NotificationEvent.objects.filter(recipient_user=self.request.user)
        if self.request.query_params.get("unread") == "1":
            qs = qs.filter(read_at__isnull=True)
        return qs

    def list(self, request, *args, **kwargs):
        rows = self.get_queryset()[:200]
        return Response(self.get_serializer(rows, many=True).data)

    @action(detail=False, methods=["get"], url_path="unread-count")
    def unread_count(self, request):
        n = NotificationEvent.objects.filter(
            recipient_user=request.user, read_at__isnull=True
        ).count()
        return Response({"count": n})

    @action(detail=True, methods=["patch"])
    def read(self, request, pk=None):
        event = self.get_object()
        event.mark_read()
        return Response(NotificationEventSerializer(event).data)

    @action(detail=False, methods=["post"], url_path="mark-all-read")
    def mark_all_read(self, request):
        NotificationEvent.objects.filter(
            recipient_user=request.user, read_at__isnull=True
        ).update(read_at=timezone.now())
        return Response({"ok": True})


class PreferencesView(APIView):
    """GET devuelve todas las preferencias (resolviendo defaults).
    PATCH actualiza una fila por event_type."""

    permission_classes = [IsAuthenticated, IsTenantUser]

    def get(self, request):
        existing = {
            p.event_type: p for p in NotificationPreference.objects.filter(user=request.user)
        }
        payload = []
        for ev, _ in EventType.choices:
            if ev in existing:
                payload.append(NotificationPreferenceSerializer(existing[ev]).data)
            else:
                payload.append(
                    {
                        "id": None,
                        "eventType": ev,
                        "channels": DEFAULT_CHANNELS.get(ev, []),
                        "enabled": True,
                    }
                )
        return Response(payload)

    def patch(self, request):
        ev = request.data.get("eventType")
        if ev not in dict(EventType.choices):
            return Response({"detail": "eventType inválido"}, status=400)
        pref, _ = NotificationPreference.objects.update_or_create(
            user=request.user,
            event_type=ev,
            defaults={
                "channels": request.data.get("channels", DEFAULT_CHANNELS.get(ev, [])),
                "enabled": bool(request.data.get("enabled", True)),
            },
        )
        return Response(NotificationPreferenceSerializer(pref).data)


class PushPublicKeyView(APIView):
    """Expone la VAPID public key al frontend para subscribe()."""

    permission_classes = [IsAuthenticated, IsTenantUser]

    def get(self, request):
        return Response({"publicKey": getattr(settings, "VAPID_PUBLIC_KEY", "") or None})


class PushSubscriptionView(APIView):
    """POST crea/actualiza suscripcion del dispositivo; DELETE por id."""

    permission_classes = [IsAuthenticated, IsTenantUser]

    def get(self, request):
        subs = PushSubscription.objects.filter(user=request.user)
        return Response(PushSubscriptionSerializer(subs, many=True).data)

    def post(self, request):
        payload = PushSubscribePayload(data=request.data)
        payload.is_valid(raise_exception=True)
        sub, _ = PushSubscription.objects.update_or_create(
            user=request.user,
            endpoint=payload.validated_data["endpoint"],
            defaults={
                "p256dh": payload.validated_data["p256dh"],
                "auth": payload.validated_data["auth"],
                "user_agent": payload.validated_data.get("userAgent", ""),
            },
        )
        return Response(PushSubscriptionSerializer(sub).data, status=status.HTTP_201_CREATED)

    def delete(self, request):
        endpoint = request.data.get("endpoint") or request.query_params.get("endpoint")
        if not endpoint:
            return Response({"detail": "endpoint requerido"}, status=400)
        PushSubscription.objects.filter(user=request.user, endpoint=endpoint).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
