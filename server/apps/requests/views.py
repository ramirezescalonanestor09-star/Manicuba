from __future__ import annotations

import json

from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.appointments.models import Appointment, AppointmentStatus
from apps.appointments.slot_calculator import compute_appointment_slot
from apps.availability.services import assert_slot_free
from apps.clients.models import Client
from apps.common.audit import log_action
from apps.common.images import process_upload
from apps.common.permissions import IsTenantUser
from apps.common.phone import normalize_phone
from apps.messaging.models import MessageThread

from .models import Quote, RequestImage, RequestStatus, ServiceRequest
from .serializers import (
    DecisionSerializer,
    PublicRequestCreateSerializer,
    PublicTenantSerializer,
    QuoteCreateSerializer,
    ServiceRequestSerializer,
)


class RequestViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ServiceRequestSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = (
        ServiceRequest.objects.select_related("client", "service", "quote").prefetch_related("images").all()
    )

    def get_queryset(self):
        qs = super().get_queryset()
        status_filter = self.request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        return qs

    @action(detail=True, methods=["patch"])
    def status(self, request, pk=None):
        obj = self.get_object()
        new = request.data.get("status")
        if new not in dict(RequestStatus.choices):
            return Response(
                {"detail": "Estado invalido"}, status=status.HTTP_400_BAD_REQUEST
            )
        obj.status = new
        obj.save(update_fields=["status"])
        return Response({"status": obj.status})

    @action(detail=True, methods=["post"])
    def quote(self, request, pk=None):
        obj = self.get_object()
        s = QuoteCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        payload = s.validated_data
        quote, _ = Quote.objects.update_or_create(
            request=obj,
            defaults={
                "amount": payload["amount"],
                "currency": payload["currency"],
                "message": payload.get("message", ""),
                "valid_until": payload.get("validUntil"),
                "sent_at": timezone.now(),
            },
        )
        obj.status = RequestStatus.QUOTED
        obj.save(update_fields=["status"])
        log_action(
            tenant=connection.tenant, user=request.user,
            action="CREATE_QUOTE", entity="Quote", entity_id=quote.id,
            metadata={"amount": float(quote.amount), "currency": quote.currency},
        )
        public_url = f"{settings.WEB_PUBLIC_URL}/r/{obj.public_token}"
        return Response({"quote": {"id": quote.id, "amount": float(quote.amount), "currency": quote.currency},
                         "preview": {"publicUrl": public_url}})


class PublicTenantView(APIView):
    """GET /api/public/tenants/<slug>/: perfil + servicios + galeria."""

    permission_classes = [AllowAny]
    throttle_scope = "public_read"

    def get(self, request, slug: str):
        tenant = connection.tenant  # type: ignore[attr-defined]
        if tenant.schema_name != slug:
            # Sirve solo el tenant del host (django-tenants lo resuelve por Host).
            return Response({"detail": "Manicuri no encontrada"}, status=404)
        return Response(PublicTenantSerializer(tenant).data)


class PublicRequestCreateView(APIView):
    """POST multipart con `payload` (JSON) + `images` (hasta 5)."""

    permission_classes = [AllowAny]
    throttle_scope = "public_write"

    def post(self, request, slug: str):
        tenant = connection.tenant  # type: ignore[attr-defined]
        if tenant.schema_name != slug:
            return Response({"detail": "Manicuri no encontrada"}, status=404)

        raw_payload = request.data.get("payload")
        if not raw_payload:
            return Response({"detail": "payload requerido"}, status=400)
        try:
            payload = json.loads(raw_payload)
        except json.JSONDecodeError:
            return Response({"detail": "payload no es JSON valido"}, status=400)

        serializer = PublicRequestCreateSerializer(data=payload)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        images = request.FILES.getlist("images") or []
        if len(images) > 5:
            return Response({"detail": "Maximo 5 fotos"}, status=400)

        phone = normalize_phone(data["phone"])
        client, client_created = Client.objects.get_or_create(
            phone_e164=phone,
            defaults={"full_name": data["fullName"], "email": data.get("email", "") or ""},
        )
        # Si ya existia no se toca su ficha: cualquiera puede escribir un telefono
        # ajeno en el formulario publico. Solo se completa el correo si faltaba.
        if not client_created and data.get("email") and not client.email:
            client.email = data["email"]
            client.save(update_fields=["email"])

        with transaction.atomic():
            req = ServiceRequest.objects.create(
                client=client,
                service_id=data.get("serviceId"),
                description=data["description"],
                allergies_note=data.get("allergiesNote", "") or "",
                budget_estimate=data.get("budgetEstimate"),
                preferred_currency=data.get("preferredCurrency"),
                preferred_channel=data.get("preferredChannel"),
                requested_slot=data.get("requestedSlot"),
            )
            thread = MessageThread.objects.create(client=client, request=req)

            for f in images:
                processed = process_upload(f.read(), filename_hint=f.name)
                RequestImage.objects.create(
                    request=req, image=processed.content, mime=processed.mime,
                    width=processed.width, height=processed.height, size=processed.size,
                )

        # El signal `on_request_created` dispara las notificaciones (in-app + email + push).
        log_action(
            tenant=tenant, action="CREATE_PUBLIC_REQUEST", entity="ServiceRequest",
            entity_id=req.id, metadata={"client_id": client.id},
        )

        return Response(
            {
                "requestId": req.id,
                "publicToken": req.public_token,
                "threadToken": thread.public_token if hasattr(thread, "public_token") else None,
                "publicUrl": f"{settings.WEB_PUBLIC_URL}/r/{req.public_token}",
                # Llave de "Mis citas": solo para una clienta nueva. Si el telefono ya
                # existia, este dispositivo ve solo esta solicitud hasta que la manicuri
                # le envie su enlace personal (evita ver el historial de otra persona).
                "clientKey": client.ensure_access_token() if client_created else None,
            },
            status=status.HTTP_201_CREATED,
        )


class PublicRequestView(APIView):
    """GET y decision POST sobre la solicitud via publicToken."""

    permission_classes = [AllowAny]
    throttle_scope = "public_read"

    def get(self, request, token: str):
        req = (
            ServiceRequest.objects.select_related("client", "service", "quote")
            .prefetch_related("images")
            .filter(public_token=token)
            .first()
        )
        if not req:
            return Response({"detail": "No encontrado"}, status=404)
        tenant = connection.tenant  # type: ignore[attr-defined]
        data = ServiceRequestSerializer(req).data
        data["tenant"] = {
            "businessName": tenant.business_name, "ownerName": tenant.owner_name,
            "phoneE164": tenant.phone_e164, "slug": tenant.slug,
            "brandTheme": tenant.brand_theme,
        }
        thread = getattr(req, "thread", None) or MessageThread.objects.filter(request=req).first()
        data["thread"] = {"id": thread.id, "publicToken": thread.public_token} if thread else None
        return Response(data)


class PublicDecisionView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "public_write"

    def post(self, request, token: str):
        req = ServiceRequest.objects.select_related("quote", "service").filter(public_token=token).first()
        if not req or not hasattr(req, "quote"):
            return Response({"detail": "No encontrado"}, status=404)
        s = DecisionSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        if s.validated_data["decision"] == "REJECT":
            with transaction.atomic():
                req.quote.rejected_at = timezone.now()
                req.quote.save(update_fields=["rejected_at"])
                req.status = RequestStatus.REJECTED
                req.save(update_fields=["status"])
            return Response({"status": "REJECTED"})

        slot = compute_appointment_slot(
            requested_slot=req.requested_slot,
            service_duration_min=req.service.duration_min if req.service_id else None,
        )
        assert_slot_free(slot.start, slot.end)
        with transaction.atomic():
            req.quote.accepted_at = timezone.now()
            req.quote.save(update_fields=["accepted_at"])
            req.status = RequestStatus.ACCEPTED
            req.save(update_fields=["status"])
            appt = Appointment.objects.create(
                client=req.client,
                service=req.service,
                request=req,
                start_at=slot.start,
                end_at=slot.end,
                status=AppointmentStatus.CONFIRMED,
                price_final=req.quote.amount,
                currency=req.quote.currency,
            )

        from apps.notifications.tasks import schedule_appointment_reminder
        job = schedule_appointment_reminder(appt.id, slot.start)
        if job:
            Appointment.objects.filter(pk=appt.pk).update(reminder_job_id=job)

        log_action(
            tenant=connection.tenant, action="ACCEPT_QUOTE", entity="ServiceRequest",
            entity_id=req.id, metadata={"appointmentId": appt.id},
        )
        return Response({"status": "ACCEPTED", "appointmentId": appt.id})


class PublicMeView(APIView):
    """POST /api/public/me/: lo que la clienta ve en "Mis citas".

    Body: {clientKey?, requestTokens?: [..]}. Con la llave personal ve todo su
    historial; sin ella, solo las solicitudes hechas desde ese telefono (y sus
    citas). Nunca devuelve notas privadas ni datos de otras clientas.
    """

    permission_classes = [AllowAny]
    throttle_scope = "public_read"

    def post(self, request):
        from apps.appointments.models import Appointment

        tenant = connection.tenant  # type: ignore[attr-defined]
        key = request.data.get("clientKey")
        tokens = request.data.get("requestTokens") or []
        if not isinstance(tokens, list):
            tokens = []
        tokens = [t for t in tokens if isinstance(t, str)][:50]

        client = None
        if isinstance(key, str) and key:
            client = Client.objects.filter(access_token=key).first()

        reqs = ServiceRequest.objects.select_related("service", "quote").prefetch_related("images")
        appts = Appointment.objects.select_related("service", "request")
        if client:
            reqs = reqs.filter(client=client)
            appts = appts.filter(client=client)
        elif tokens:
            reqs = reqs.filter(public_token__in=tokens)
            appts = appts.filter(request__public_token__in=tokens)
        else:
            reqs = reqs.none()
            appts = appts.none()

        def req_data(r):
            quote = getattr(r, "quote", None)
            first = next(iter(r.images.all()), None)
            return {
                "publicToken": r.public_token,
                "status": r.status,
                "description": r.description,
                "createdAt": r.created_at,
                "serviceName": r.service.name if r.service_id else None,
                "image": first.image.name if first else None,
                "quote": {
                    "amount": float(quote.amount),
                    "currency": quote.currency,
                    "validUntil": quote.valid_until,
                } if quote else None,
            }

        def appt_data(a):
            return {
                "id": a.id,
                "startAt": a.start_at,
                "endAt": a.end_at,
                "status": a.status,
                "serviceName": a.service.name if a.service_id else None,
                "priceFinal": float(a.price_final) if a.price_final is not None else None,
                "currency": a.currency,
                "paid": a.paid_at is not None,
                "amountPaid": float(a.amount_paid) if a.paid_at and a.amount_paid is not None else None,
                "requestToken": a.request.public_token if a.request_id else None,
            }

        return Response({
            "full": client is not None,
            "client": {
                "fullName": client.full_name,
                "loyaltyPoints": client.loyalty_points,
            } if client else None,
            "loyalty": {"every": tenant.loyalty_every, "discount": tenant.loyalty_discount},
            "appointments": [appt_data(a) for a in appts.order_by("-start_at")[:100]],
            "requests": [req_data(r) for r in reqs.order_by("-created_at")[:100]],
        })
