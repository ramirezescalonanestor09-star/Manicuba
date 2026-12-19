from __future__ import annotations

from rest_framework import serializers

from .models import BrandTheme, Tenant


class TenantSerializer(serializers.ModelSerializer):
    businessName = serializers.CharField(source="business_name", required=False)
    ownerName = serializers.CharField(source="owner_name", required=False)
    defaultCurrency = serializers.CharField(source="default_currency", required=False)
    loyaltyEvery = serializers.IntegerField(source="loyalty_every", required=False)
    loyaltyDiscount = serializers.IntegerField(source="loyalty_discount", required=False)
    ratesCupPerUsd = serializers.DecimalField(
        source="rates_cup_per_usd", max_digits=10, decimal_places=2, required=False, allow_null=True
    )
    ratesMlcPerUsd = serializers.DecimalField(
        source="rates_mlc_per_usd", max_digits=10, decimal_places=2, required=False, allow_null=True
    )
    availableNowUntil = serializers.DateTimeField(source="available_now_until", read_only=True)
    availableNowNote = serializers.CharField(source="available_now_note", read_only=True)
    phoneE164 = serializers.CharField(source="phone_e164", read_only=True)
    retouchDays = serializers.IntegerField(source="retouch_days", required=False, min_value=7, max_value=120)
    birthdayDiscount = serializers.IntegerField(
        source="birthday_discount", required=False, min_value=0, max_value=100
    )
    referralPoints = serializers.IntegerField(
        source="referral_points", required=False, min_value=0, max_value=20
    )
    brandTheme = serializers.ChoiceField(
        source="brand_theme", choices=BrandTheme.choices, required=False
    )

    class Meta:
        model = Tenant
        fields = (
            "id", "slug", "businessName", "ownerName", "phoneE164", "email", "bio",
            "defaultCurrency", "timezone", "loyaltyEvery", "loyaltyDiscount",
            "ratesCupPerUsd", "ratesMlcPerUsd", "availableNowUntil", "availableNowNote",
            "brandTheme", "retouchDays", "birthdayDiscount", "referralPoints",
        )
        read_only_fields = ("id", "slug", "email")


class AvailableNowSerializer(serializers.Serializer):
    until = serializers.DateTimeField(allow_null=True)
    note = serializers.CharField(max_length=160, required=False, allow_blank=True)
