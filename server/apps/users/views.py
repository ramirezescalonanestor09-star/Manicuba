from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from apps.common.audit import log_action

from .models import User
from .serializers import (
    ForgotPasswordSerializer,
    MeSerializer,
    RegisterSerializer,
    ResetPasswordSerializer,
    _session_payload,
)


def _starter_schedule(tenant) -> None:
    """Horario inicial de un salon nuevo: lunes a sabado de 9 a 6.

    Sin horario, las clientas no ven horas libres y se aceptarian citas a cualquier hora.
    La manicuri lo ajusta luego en Agenda.
    """
    from datetime import time

    from django_tenants.utils import tenant_context

    from apps.availability.models import AvailabilityWindow

    with tenant_context(tenant):
        if not AvailabilityWindow.objects.exists():
            AvailabilityWindow.objects.bulk_create(
                AvailabilityWindow(day_of_week=d, start_time=time(9, 0), end_time=time(18, 0))
                for d in range(1, 7)  # 0 = domingo
            )


STARTER_SERVICES = [
    ("Manicure clasico", "Limado, cuticula y esmalte tradicional.", 45),
    ("Esmaltado en gel", "Esmalte semipermanente que dura hasta tres semanas.", 60),
    ("Unas acrilicas", "Extension en acrilico con la forma y el largo que elijas.", 120),
    ("Retoque o relleno", "Mantenimiento de unas ya puestas.", 75),
    ("Pedicure", "Cuidado completo de pies con esmaltado.", 60),
]
STARTER_TEMPLATES = [
    ("Precio final", "Este es el precio final por lo que me pides. Si te parece bien, "
                     "acepta aqui mismo y elige tu hora."),
    ("Necesito mas detalles", "Para darte un precio exacto necesito saber el largo y si quieres "
                              "decoracion en todas las unas. ¿Me cuentas por el chat?"),
]
STARTER_TIPS = [
    ("Las primeras 24 horas", "Evita agua muy caliente y productos de limpieza sin guantes."),
    ("Hidrata tus cuticulas", "Un poco de aceite cada noche hace que el trabajo dure mas."),
    ("No las arranques", "Si una una se levanta, escribeme: la reparo sin danar tu una natural."),
]


def _starter_content(tenant) -> None:
    """Servicios, plantillas y consejos de ejemplo para que el salon no arranque vacio.

    Los servicios van sin precio: la manicuri pone los suyos. Todo se puede editar o borrar.
    """
    from django_tenants.utils import tenant_context

    from apps.engagement.models import CareTip
    from apps.quote_templates.models import QuoteTemplate
    from apps.services.models import Service

    with tenant_context(tenant):
        if not Service.objects.exists():
            Service.objects.bulk_create(
                Service(name=n, description=d, duration_min=m) for n, d, m in STARTER_SERVICES
            )
        if not QuoteTemplate.objects.exists():
            QuoteTemplate.objects.bulk_create(
                QuoteTemplate(name=n, body=b) for n, b in STARTER_TEMPLATES
            )
        if not CareTip.objects.exists():
            CareTip.objects.bulk_create(
                CareTip(title=t, body=b, position=i) for i, (t, b) in enumerate(STARTER_TIPS)
            )


class RegisterView(APIView):
    """Registro: crea Tenant + Domain + User OWNER y devuelve sesion."""
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    permission_classes = [AllowAny]

    def post(self, request):
        host = request.get_host().split(":")[0]
        # En dev usamos lvh.me, en prod manicuba.app.
        if host.split(".")[-1] == "localhost":
            base = "localhost"
        else:
            base = ".".join(host.split(".")[-2:]) if "." in host else "manicuba.app"
        serializer = RegisterSerializer(data=request.data, context={"host": base})
        # Un salon nuevo solo puede crearse desde el schema publico; asi el registro
        # funciona tambien si la peticion llega por el subdominio de otro salon.
        from django_tenants.utils import schema_context

        with schema_context("public"):
            serializer.is_valid(raise_exception=True)
            user = serializer.save()
        _starter_schedule(user.tenant)
        _starter_content(user.tenant)
        refresh = RefreshToken.for_user(user)
        refresh["sub"] = str(user.id)
        refresh["tid"] = str(user.tenant_id or "")
        refresh["role"] = user.role
        refresh["email"] = user.email
        access = str(refresh.access_token)

        log_action(
            tenant=user.tenant,
            user=user,
            action="REGISTER",
            entity="Tenant",
            entity_id=str(user.tenant_id),
        )
        return Response(
            _session_payload(user, access, str(refresh)), status=status.HTTP_201_CREATED
        )


class LoginView(TokenObtainPairView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"
    permission_classes = [AllowAny]


class RefreshView(TokenRefreshView):
    permission_classes = [AllowAny]


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        tenant = request.user.tenant
        return Response(
            {
                "user": MeSerializer(request.user).data,
                "tenant": (
                    {
                        "id": str(tenant.id),
                        "slug": tenant.slug,
                        "businessName": tenant.business_name,
                        "ownerName": tenant.owner_name,
                        "defaultCurrency": tenant.default_currency,
                        "timezone": tenant.timezone,
                        "phoneE164": tenant.phone_e164,
                        "email": tenant.email,
                        "bio": tenant.bio,
                        "loyaltyEvery": tenant.loyalty_every,
                        "loyaltyDiscount": tenant.loyalty_discount,
                    }
                    if tenant
                    else None
                ),
            }
        )


class ForgotPasswordView(APIView):
    """Envia enlace de reset (vence 1h). Siempre responde 204 para no filtrar
    si el email existe o no."""
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].lower()
        user = User.objects.filter(email=email).first()
        if user:
            raw = secrets.token_hex(32)
            token_hash = hashlib.sha256(raw.encode()).hexdigest()
            user.password_reset_token_hash = token_hash
            user.password_reset_expires_at = timezone.now() + timedelta(hours=1)
            user.save(update_fields=["password_reset_token_hash", "password_reset_expires_at"])
            link = f"{settings.WEB_PUBLIC_URL}/reset-password?token={raw}"
            send_mail(
                "Restablecer contrasena - Manicuba",
                f"Para restablecer tu contrasena, abre este enlace (vence en 1h):\n\n{link}",
                settings.DEFAULT_FROM_EMAIL,
                [user.email],
                fail_silently=True,
            )
            log_action(
                tenant=user.tenant,
                user=user,
                action="REQUEST_PASSWORD_RESET",
                entity="User",
                entity_id=str(user.id),
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class ResetPasswordView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        raw = serializer.validated_data["token"]
        token_hash = hashlib.sha256(raw.encode()).hexdigest()
        user = User.objects.filter(password_reset_token_hash=token_hash).first()
        if not user or not user.password_reset_expires_at or user.password_reset_expires_at < timezone.now():
            return Response(
                {"detail": "Token invalido o vencido", "code": "invalid_token"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        with transaction.atomic():
            user.set_password(serializer.validated_data["password"])
            user.password_reset_token_hash = ""
            user.password_reset_expires_at = None
            user.save()
        log_action(
            tenant=user.tenant,
            user=user,
            action="RESET_PASSWORD",
            entity="User",
            entity_id=str(user.id),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
