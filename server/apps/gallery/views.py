from __future__ import annotations

from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated

from apps.common.images import process_upload
from apps.common.permissions import IsTenantUser

from .models import GalleryItem
from .serializers import GalleryItemSerializer


class GalleryViewSet(viewsets.ModelViewSet):
    serializer_class = GalleryItemSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = GalleryItem.objects.all()

    def perform_create(self, serializer):
        raw = self.request.FILES.get("image")
        if raw:
            processed = process_upload(raw.read(), filename_hint=raw.name)
            serializer.save(image=processed.content)
        else:
            serializer.save()
