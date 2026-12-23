from __future__ import annotations

from rest_framework import serializers

from .models import NotificationEvent, NotificationPreference, PushSubscription


class NotificationEventSerializer(serializers.ModelSerializer):
    eventType = serializers.CharField(source="event_type", read_only=True)
    readAt = serializers.DateTimeField(source="read_at", read_only=True)
    createdAt = serializers.DateTimeField(source="created_at", read_only=True)

    class Meta:
        model = NotificationEvent
        fields = ("id", "eventType", "title", "body", "link", "data", "readAt", "createdAt")


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    eventType = serializers.CharField(source="event_type")

    class Meta:
        model = NotificationPreference
        fields = ("id", "eventType", "channels", "enabled")


class PushSubscriptionSerializer(serializers.ModelSerializer):
    userAgent = serializers.CharField(source="user_agent", required=False, allow_blank=True)

    class Meta:
        model = PushSubscription
        fields = ("id", "endpoint", "p256dh", "auth", "userAgent", "created_at")
        read_only_fields = ("id", "created_at")


class PushSubscribePayload(serializers.Serializer):
    """Shape que manda el navegador: endpoint + keys (del `PushSubscription` nativo)."""

    endpoint = serializers.URLField(max_length=1024)
    p256dh = serializers.CharField(max_length=200)
    auth = serializers.CharField(max_length=200)
    userAgent = serializers.CharField(required=False, allow_blank=True, max_length=300)
