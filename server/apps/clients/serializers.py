from __future__ import annotations

from rest_framework import serializers

from apps.common.phone import normalize_phone

from .models import Client


class ClientSerializer(serializers.ModelSerializer):
    fullName = serializers.CharField(source="full_name")
    phoneE164 = serializers.CharField(source="phone_e164", read_only=True)
    phone = serializers.CharField(write_only=True, required=False)
    notesPrivate = serializers.CharField(source="notes_private", required=False, allow_blank=True)
    loyaltyPoints = serializers.IntegerField(source="loyalty_points", read_only=True)

    class Meta:
        model = Client
        fields = (
            "id",
            "fullName",
            "phoneE164",
            "phone",
            "email",
            "notesPrivate",
            "allergies",
            "preferences",
            "loyaltyPoints",
            "birthday",
        )

    def create(self, validated):
        raw = validated.pop("phone", None)
        if raw:
            validated["phone_e164"] = normalize_phone(raw)
        return super().create(validated)

    def update(self, instance, validated):
        raw = validated.pop("phone", None)
        if raw:
            validated["phone_e164"] = normalize_phone(raw)
        return super().update(instance, validated)
