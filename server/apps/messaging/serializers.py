from rest_framework import serializers

from .models import Message, MessageAttachment, MessageThread


class AttachmentSerializer(serializers.ModelSerializer):
    storageKey = serializers.CharField(source="image.name", read_only=True)

    class Meta:
        model = MessageAttachment
        fields = ("id", "storageKey", "mime", "width", "height")


class MessageSerializer(serializers.ModelSerializer):
    fromType = serializers.CharField(source="from_type")
    createdAt = serializers.DateTimeField(source="created_at", read_only=True)
    attachments = AttachmentSerializer(many=True, read_only=True)

    class Meta:
        model = Message
        fields = ("id", "fromType", "body", "createdAt", "attachments")


class ThreadSerializer(serializers.ModelSerializer):
    publicToken = serializers.CharField(source="public_token", read_only=True)
    messages = MessageSerializer(many=True, read_only=True)
    client = serializers.SerializerMethodField()

    class Meta:
        model = MessageThread
        fields = ("id", "publicToken", "messages", "client", "last_message_at")

    def get_client(self, obj):
        return {"fullName": obj.client.full_name, "phoneE164": obj.client.phone_e164}


class MessageCreateSerializer(serializers.Serializer):
    body = serializers.CharField(min_length=1, max_length=2000)
