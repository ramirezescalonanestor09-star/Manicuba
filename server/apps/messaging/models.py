from __future__ import annotations

import secrets

from django.db import models


class MessageSenderType(models.TextChoices):
    CLIENT = "CLIENT"
    MANICURI = "MANICURI"
    SYSTEM = "SYSTEM"


def _public_token() -> str:
    from apps.tenants.middleware import token_prefix

    return token_prefix() + secrets.token_urlsafe(18)


class MessageThread(models.Model):
    client = models.ForeignKey("clients.Client", on_delete=models.CASCADE, related_name="threads")
    request = models.OneToOneField(
        "requests.ServiceRequest", on_delete=models.CASCADE, null=True, blank=True, related_name="thread"
    )
    public_token = models.CharField(max_length=40, unique=True, default=_public_token)
    last_message_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-last_message_at"]


class Message(models.Model):
    thread = models.ForeignKey(MessageThread, on_delete=models.CASCADE, related_name="messages")
    from_type = models.CharField(max_length=10, choices=MessageSenderType.choices)
    body = models.TextField(blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["thread", "created_at"])]


class MessageAttachment(models.Model):
    message = models.ForeignKey(Message, on_delete=models.CASCADE, related_name="attachments")
    image = models.ImageField(upload_to="attachments/")
    mime = models.CharField(max_length=40, default="image/webp")
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    size = models.PositiveIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
