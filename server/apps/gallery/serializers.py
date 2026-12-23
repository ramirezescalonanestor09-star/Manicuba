from rest_framework import serializers

from .models import GalleryItem


class GalleryItemSerializer(serializers.ModelSerializer):
    storageKey = serializers.CharField(source="image.name", read_only=True)

    class Meta:
        model = GalleryItem
        fields = ("id", "image", "storageKey", "caption", "tags", "is_public", "created_at")
        extra_kwargs = {"image": {"write_only": True, "required": False}}
