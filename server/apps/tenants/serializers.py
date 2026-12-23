from __future__ import annotations

from rest_framework import serializers

from .models import REFERRAL_BONUS_DAYS, BrandTheme, Currency, Tenant


class TenantSerializer(serializers.ModelSerializer):
    businessName = serializers.CharField(source="business_name", required=False)
    ownerName = serializers.CharField(source="owner_name", required=False)
    defaultCurrency = serializers.ChoiceField(
        source="default_currency", choices=Currency.choices, required=False
    )
    loyaltyEvery = serializers.IntegerField(
        source="loyalty_every", required=False, min_value=1, max_value=100
    )
    loyaltyDiscount = serializers.IntegerField(
        source="loyalty_discount", required=False, min_value=0, max_value=100
    )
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

    autoQuote = serializers.BooleanField(source="auto_quote", required=False)
    cancelHours = serializers.IntegerField(
        source="cancel_hours", required=False, min_value=0, max_value=168
    )
    faqs = serializers.ListField(child=serializers.DictField(), required=False, max_length=12)

    def validate_faqs(self, value):
        clean = []
        for item in value:
            q = str(item.get("q", "")).strip()[:120]
            a = str(item.get("a", "")).strip()[:400]
            if q and a:
                clean.append({"q": q, "a": a})
        return clean

    subscription = serializers.SerializerMethodField()

    def get_subscription(self, t: Tenant) -> dict:
        from django.conf import settings
        from django.utils import timezone

        left = (t.paid_until - timezone.now()).days + 1 if t.paid_until else 0
        return {
            "status": t.subscription_status,
            "paidUntil": t.paid_until,
            "daysLeft": max(left, 0),
            "priceUsd": getattr(settings, "SUBSCRIPTION_PRICE_USD", None),
            "referralCode": t.referral_code,
            "bonusDays": REFERRAL_BONUS_DAYS,
            "invited": t.referrals.count(),
            "rewarded": t.referrals.filter(referral_rewarded_at__isnull=False).count(),
        }

    class Meta:
        model = Tenant
        fields = (
            "id", "slug", "businessName", "ownerName", "phoneE164", "email", "bio",
            "defaultCurrency", "timezone", "loyaltyEvery", "loyaltyDiscount",
            "ratesCupPerUsd", "ratesMlcPerUsd", "availableNowUntil", "availableNowNote",
            "brandTheme", "retouchDays", "birthdayDiscount", "referralPoints", "subscription",
            "autoQuote", "cancelHours", "faqs",
        )
        read_only_fields = ("id", "slug", "email")


class AvailableNowSerializer(serializers.Serializer):
    until = serializers.DateTimeField(allow_null=True)
    note = serializers.CharField(max_length=160, required=False, allow_blank=True)
