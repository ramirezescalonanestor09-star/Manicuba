from __future__ import annotations

import re

from django.conf import settings
from django.db import transaction
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from apps.common.phone import normalize_phone
from apps.tenants.models import Currency, Domain, Tenant

from .models import User

# Sin guion bajo: el slug es tambien el subdominio y los navegadores no lo aceptan ahi.
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$")
RESERVED_SLUGS = {
    "www", "api", "app", "admin", "mail", "static", "media", "files", "public", "manicuba",
    "soporte", "ayuda", "login", "registro",
}


class SessionSerializer(serializers.Serializer):
    """Shape que consume el frontend (el mismo que Node devolvia)."""

    tokens = serializers.DictField()
    tenant = serializers.DictField()
    user = serializers.DictField()


def _session_payload(user: User, access: str, refresh: str) -> dict:
    return {
        "tokens": {
            "accessToken": access,
            "refreshToken": refresh,
            "expiresIn": int(settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"].total_seconds()),
        },
        "tenant": {
            "id": str(user.tenant_id) if user.tenant_id else "",
            "slug": user.tenant.slug if user.tenant_id else "",
            "businessName": user.tenant.business_name if user.tenant_id else "",
        },
        "user": {
            "id": str(user.id),
            "email": user.email,
            "name": user.name,
            "role": user.role,
        },
    }


class RegisterSerializer(serializers.Serializer):
    business_name = serializers.CharField(max_length=80)
    owner_name = serializers.CharField(max_length=80)
    email = serializers.EmailField()
    phone = serializers.CharField(max_length=20)
    password = serializers.CharField(min_length=8, max_length=128, write_only=True)
    slug = serializers.CharField(max_length=40)
    default_currency = serializers.ChoiceField(
        choices=Currency.choices, default=Currency.CUP
    )
    timezone = serializers.CharField(max_length=60, default="America/Havana")
    # Codigo de la manicuri que la invito (opcional; uno desconocido se ignora).
    ref = serializers.CharField(max_length=16, required=False, allow_blank=True)

    def to_internal_value(self, data):
        # El frontend manda camelCase.
        rename = {
            "businessName": "business_name",
            "ownerName": "owner_name",
            "defaultCurrency": "default_currency",
        }
        for src, dst in rename.items():
            if src in data and dst not in data:
                data = {**data, dst: data[src]}
        return super().to_internal_value(data)

    def validate_slug(self, value: str) -> str:
        value = value.lower()
        if not SLUG_RE.match(value):
            raise serializers.ValidationError("De 3 a 40 letras minusculas, numeros o guiones")
        if Tenant.objects.filter(slug=value).exists():
            raise serializers.ValidationError("Ese enlace ya esta tomado")
        if value == "public" or value in RESERVED_SLUGS or value.startswith("pg-"):
            raise serializers.ValidationError("Slug reservado")
        return value

    def validate_email(self, value: str) -> str:
        if User.objects.filter(email=value.lower()).exists():
            raise serializers.ValidationError("Ese correo ya esta registrado")
        return value.lower()

    @transaction.atomic
    def create(self, validated):
        phone = normalize_phone(validated["phone"])
        tenant = Tenant.objects.create(
            schema_name=validated["slug"],
            slug=validated["slug"],
            business_name=validated["business_name"],
            owner_name=validated["owner_name"],
            phone_e164=phone,
            email=validated["email"],
            default_currency=validated.get("default_currency", Currency.CUP),
            timezone=validated.get("timezone", "America/Havana"),
            referred_by=Tenant.objects.filter(referral_code=validated["ref"]).first()
            if validated.get("ref")
            else None,
        )
        host = self.context.get("host", "manicuba.app")
        Domain.objects.create(domain=f"{tenant.slug}.{host}", tenant=tenant, is_primary=True)
        user = User.objects.create_user(
            email=validated["email"],
            password=validated["password"],
            name=validated["owner_name"],
            phone_e164=phone,
            role="OWNER",
            tenant=tenant,
        )
        return user


class ManicubaTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Login: ademas del par de tokens devuelve tenant + user (shape del frontend)."""

    @classmethod
    def get_token(cls, user: User):
        token = super().get_token(user)
        # PyJWT 2.10+ exige que 'sub' sea string (RFC 7519); por defecto
        # SimpleJWT mete el id como int y rompe la validacion.
        token["sub"] = str(user.id)
        token["tid"] = str(user.tenant_id) if user.tenant_id else ""
        token["role"] = user.role
        token["email"] = user.email
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        user: User = self.user  # type: ignore[assignment]
        return _session_payload(user, data["access"], data["refresh"])


class ForgotPasswordSerializer(serializers.Serializer):
    email = serializers.EmailField()


class ResetPasswordSerializer(serializers.Serializer):
    token = serializers.CharField(min_length=10, max_length=128)
    password = serializers.CharField(min_length=8, max_length=128, write_only=True)


class MeSerializer(serializers.ModelSerializer):
    tenant_id = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "email", "name", "role", "tenant_id")
        read_only_fields = fields

    def get_tenant_id(self, obj: User) -> str:
        return str(obj.tenant_id) if obj.tenant_id else ""
