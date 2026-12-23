from __future__ import annotations

from decimal import Decimal

from rest_framework import serializers

from .models import Currency, NotificationChannel, Quote, RequestImage, ServiceRequest


class RequestImageSerializer(serializers.ModelSerializer):
    storageKey = serializers.CharField(source="image.name", read_only=True)

    class Meta:
        model = RequestImage
        fields = ("id", "storageKey", "mime", "width", "height")


class QuoteSerializer(serializers.ModelSerializer):
    validUntil = serializers.DateTimeField(source="valid_until", required=False, allow_null=True)
    acceptedAt = serializers.DateTimeField(source="accepted_at", read_only=True)
    rejectedAt = serializers.DateTimeField(source="rejected_at", read_only=True)
    sentAt = serializers.DateTimeField(source="sent_at", read_only=True)

    class Meta:
        model = Quote
        fields = ("id", "amount", "currency", "message", "validUntil", "sentAt", "acceptedAt", "rejectedAt")


class QuoteCreateSerializer(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))
    currency = serializers.ChoiceField(choices=Currency.choices)
    message = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    validUntil = serializers.DateTimeField(required=False, allow_null=True)


class ServiceRequestSerializer(serializers.ModelSerializer):
    publicToken = serializers.CharField(source="public_token", read_only=True)
    requestedSlot = serializers.DateTimeField(source="requested_slot", read_only=True)
    allergiesNote = serializers.CharField(source="allergies_note", read_only=True)
    budgetEstimate = serializers.DecimalField(
        source="budget_estimate", max_digits=10, decimal_places=2, read_only=True
    )
    preferredCurrency = serializers.CharField(source="preferred_currency", read_only=True)
    preferredChannel = serializers.CharField(source="preferred_channel", read_only=True)
    createdAt = serializers.DateTimeField(source="created_at", read_only=True)
    images = RequestImageSerializer(many=True, read_only=True)
    quote = QuoteSerializer(read_only=True)
    client = serializers.SerializerMethodField(read_only=True)
    service = serializers.SerializerMethodField(read_only=True)
    appointment = serializers.SerializerMethodField(read_only=True)
    inspiration = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = ServiceRequest
        fields = (
            "id", "publicToken", "description", "allergiesNote",
            "budgetEstimate", "preferredCurrency", "preferredChannel",
            "requestedSlot", "status", "images", "quote", "client", "service", "inspiration",
            "appointment",
            "createdAt",
        )
        read_only_fields = fields

    def get_inspiration(self, obj):
        g = obj.inspiration
        return {"id": g.id, "storageKey": g.image.name, "caption": g.caption} if g else None

    def get_client(self, obj):
        c = obj.client
        return {
            "id": c.id, "fullName": c.full_name, "phoneE164": c.phone_e164,
            "email": c.email or None,
        }

    def get_appointment(self, obj):
        # Cita vigente de esta solicitud. Aceptada y sin cita = falta agendarla.
        a = getattr(obj, "appointment", None)
        return {"id": a.id, "startAt": a.start_at.isoformat(), "status": a.status} if a else None

    def get_service(self, obj):
        if not obj.service_id:
            return None
        s = obj.service
        num = lambda v: float(v) if v is not None else None  # noqa: E731
        return {
            "id": s.id, "name": s.name, "durationMin": s.duration_min,
            "priceCUP": num(s.price_cup), "priceMLC": num(s.price_mlc), "priceUSD": num(s.price_usd),
        }


class PublicRequestCreateSerializer(serializers.Serializer):
    fullName = serializers.CharField(max_length=120)
    phone = serializers.CharField(max_length=20)
    email = serializers.EmailField(required=False, allow_blank=True)
    description = serializers.CharField(min_length=5, max_length=2000)
    allergiesNote = serializers.CharField(required=False, allow_blank=True, max_length=500)
    budgetEstimate = serializers.DecimalField(
        max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=Decimal("0")
    )
    preferredCurrency = serializers.ChoiceField(choices=Currency.choices, required=False, allow_null=True)
    preferredChannel = serializers.ChoiceField(
        choices=NotificationChannel.choices, required=False, allow_null=True
    )
    requestedSlot = serializers.DateTimeField(required=False, allow_null=True)
    serviceId = serializers.IntegerField(required=False, allow_null=True)
    inspirationId = serializers.IntegerField(required=False, allow_null=True)
    ref = serializers.CharField(required=False, allow_blank=True, allow_null=True, max_length=20)
    consentContact = serializers.BooleanField()

    def validate_consentContact(self, value: bool) -> bool:
        if not value:
            raise serializers.ValidationError("Debes aceptar el contacto")
        return value

    def validate_requestedSlot(self, value):
        if value is None:
            return None
        from datetime import timedelta

        from django.utils import timezone
        if value < timezone.now() - timedelta(minutes=1):
            raise serializers.ValidationError("La fecha solicitada no puede estar en el pasado")
        return value


class DecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=[("ACCEPT", "ACCEPT"), ("REJECT", "REJECT")])
    note = serializers.CharField(required=False, allow_blank=True, max_length=500)
    # Hora elegida al aceptar, o `coordinate` para aceptar y cuadrar la hora despues.
    slot = serializers.DateTimeField(required=False, allow_null=True)
    coordinate = serializers.BooleanField(required=False, default=False)


class PublicTenantSerializer(serializers.Serializer):
    """Datos publicos del perfil (lo que ve la clienta al llegar al link)."""

    slug = serializers.CharField()
    businessName = serializers.CharField(source="business_name")
    ownerName = serializers.CharField(source="owner_name")
    bio = serializers.CharField(allow_blank=True)
    brandTheme = serializers.CharField(source="brand_theme")
    defaultCurrency = serializers.CharField(source="default_currency")
    availableNowUntil = serializers.DateTimeField(source="available_now_until", allow_null=True)
    availableNowNote = serializers.CharField(source="available_now_note", allow_blank=True)
    services = serializers.SerializerMethodField()
    galleryItems = serializers.SerializerMethodField()
    careTips = serializers.SerializerMethodField()
    faqs = serializers.JSONField()
    cancelHours = serializers.IntegerField(source="cancel_hours")

    def get_careTips(self, tenant):
        from apps.engagement.models import CareTip
        return [{"id": t.id, "title": t.title, "body": t.body} for t in CareTip.objects.all()[:12]]

    def get_services(self, tenant):
        from apps.services.models import Service
        return [
            {
                "id": s.id, "name": s.name, "description": s.description,
                "durationMin": s.duration_min,
                "priceCUP": float(s.price_cup) if s.price_cup is not None else None,
                "priceMLC": float(s.price_mlc) if s.price_mlc is not None else None,
                "priceUSD": float(s.price_usd) if s.price_usd is not None else None,
                "coverImage": s.cover_image.url if s.cover_image else None,
            }
            for s in Service.objects.filter(active=True)
        ]

    def get_galleryItems(self, tenant):
        from apps.gallery.models import GalleryItem
        return [
            {"id": g.id, "storageKey": g.image.name, "caption": g.caption}
            for g in GalleryItem.objects.filter(is_public=True)[:24]
        ]
