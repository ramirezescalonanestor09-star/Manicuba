from __future__ import annotations

from rest_framework import serializers

from .models import Service


class ServiceSerializer(serializers.ModelSerializer):
    durationMin = serializers.IntegerField(source="duration_min")
    priceCUP = serializers.DecimalField(
        source="price_cup", max_digits=10, decimal_places=2, required=False, allow_null=True
    )
    priceMLC = serializers.DecimalField(
        source="price_mlc", max_digits=10, decimal_places=2, required=False, allow_null=True
    )
    priceUSD = serializers.DecimalField(
        source="price_usd", max_digits=10, decimal_places=2, required=False, allow_null=True
    )
    coverImage = serializers.ImageField(source="cover_image", required=False, allow_null=True)

    class Meta:
        model = Service
        fields = (
            "id", "name", "description", "durationMin",
            "priceCUP", "priceMLC", "priceUSD", "active", "coverImage",
        )
