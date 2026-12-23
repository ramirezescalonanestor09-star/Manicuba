from __future__ import annotations

from decimal import Decimal

from rest_framework import serializers

from .models import Appointment, Currency, PaymentMethod


class AppointmentSerializer(serializers.ModelSerializer):
    clientId = serializers.IntegerField(source="client_id")
    serviceId = serializers.IntegerField(source="service_id", required=False, allow_null=True)
    requestId = serializers.IntegerField(source="request_id", required=False, allow_null=True)
    startAt = serializers.DateTimeField(source="start_at")
    endAt = serializers.DateTimeField(source="end_at")
    priceFinal = serializers.DecimalField(
        source="price_final", max_digits=10, decimal_places=2, required=False, allow_null=True
    )
    amountPaid = serializers.DecimalField(
        source="amount_paid", max_digits=10, decimal_places=2, read_only=True
    )
    tipAmount = serializers.DecimalField(
        source="tip_amount", max_digits=10, decimal_places=2, read_only=True
    )
    paymentMethod = serializers.CharField(source="payment_method", read_only=True)
    paidAt = serializers.DateTimeField(source="paid_at", read_only=True)

    clientConfirmedAt = serializers.DateTimeField(source="client_confirmed_at", read_only=True)
    resultPhoto = serializers.SerializerMethodField(read_only=True)
    client = serializers.SerializerMethodField(read_only=True)
    service = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Appointment
        fields = (
            "id", "clientId", "serviceId", "requestId",
            "startAt", "endAt", "status",
            "priceFinal", "currency",
            "amountPaid", "tipAmount", "paymentMethod", "paidAt",
            "notes", "resultPhoto", "clientConfirmedAt",
            "client", "service",
        )
        read_only_fields = ("status",)

    def get_resultPhoto(self, obj):
        return obj.result_photo.name if obj.result_photo else None

    def get_client(self, obj):
        c = obj.client
        return {
            "id": c.id,
            "fullName": c.full_name,
            "phoneE164": c.phone_e164,
            "loyaltyPoints": c.loyalty_points,
            "email": c.email or None,
            "birthday": c.birthday,
        }

    def get_service(self, obj):
        return {"id": obj.service.id, "name": obj.service.name} if obj.service_id else None


class PaymentSerializer(serializers.Serializer):
    amountPaid = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"))
    tipAmount = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0"), required=False, allow_null=True
    )
    currency = serializers.ChoiceField(choices=Currency.choices)
    paymentMethod = serializers.ChoiceField(choices=PaymentMethod.choices)
    paidAt = serializers.DateTimeField(required=False)
    # La cola sin conexion lo envia en true: si la cita ya tiene pago, no lo pisa.
    ifUnpaid = serializers.BooleanField(required=False, default=False)
