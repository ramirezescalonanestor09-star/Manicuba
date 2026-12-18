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
from apps.notifications.service import send_notification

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
            metadata={"amount": str(quote.amount), "currency": quote.currency},
        )
        public_url = f"{settings.WEB_PUBLIC_URL}/r/{obj.public_token}"
        return Response({"quote": {"id": quote.id, "amount": str(quote.amount), "currency": quote.currency},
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
        client, _ = Client.objects.get_or_create(
            phone_e164=phone,
            defaults={"full_name": data["fullName"], "email": data.get("email", "") or ""},
        )
        # Si existe, actualiza nombre/email por si cambio.
        changed = False
        if client.full_name != data["fullName"]:
            client.full_name = data["fullName"]
            changed = True
        if data.get("email") and client.email != data["email"]:
            client.email = data["email"]
            changed = True
        if changed:
            client.save()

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

        # Notifica a la manicuri por correo.
        send_notification(
            channel="EMAIL",
            to=tenant.email,
            subject=f"Nueva solicitud de {client.full_name}",
            body=(
                f"Tienes una nueva solicitud personalizada de {client.full_name} "
                f"({phone}).\n\nDetalle: {req.description}\n\nRevisalo en tu panel."
            ),
        )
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
