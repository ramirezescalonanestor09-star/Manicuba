from __future__ import annotations

from rest_framework import mixins, serializers, viewsets
from rest_framework.permissions import IsAuthenticated

from apps.common.permissions import IsTenantUser

from .models import CareTip, WaitlistEntry


class CareTipSerializer(serializers.ModelSerializer):
    class Meta:
        model = CareTip
        fields = ("id", "title", "body", "position")


class CareTipViewSet(viewsets.ModelViewSet):
    serializer_class = CareTipSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = CareTip.objects.all()


class WaitlistSerializer(serializers.ModelSerializer):
    client = serializers.SerializerMethodField()
    createdAt = serializers.DateTimeField(source="created_at")
    offeredStartAt = serializers.DateTimeField(source="offered_start_at")

    class Meta:
        model = WaitlistEntry
        fields = ("id", "client", "note", "createdAt", "offeredStartAt")

    def get_client(self, obj):
        c = obj.client
        return {"id": c.id, "fullName": c.full_name, "phoneE164": c.phone_e164}


class WaitlistViewSet(mixins.ListModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    serializer_class = WaitlistSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = WaitlistEntry.objects.select_related("client").all()
