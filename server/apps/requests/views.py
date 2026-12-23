from __future__ import annotations

import json
from datetime import timedelta as _timedelta

from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.appointments.models import Appointment, AppointmentStatus
from apps.availability.services import assert_slot_free
from apps.clients.models import Client
from apps.common.audit import log_action
from apps.common.images import process_upload
from apps.common.permissions import IsTenantUser
from apps.common.phone import normalize_phone
from apps.gallery.models import GalleryItem
from apps.messaging.models import MessageThread

from .models import Quote, RequestImage, RequestStatus, ServiceRequest
from .serializers import (
    DecisionSerializer,
    PublicRequestCreateSerializer,
    PublicTenantSerializer,
    QuoteCreateSerializer,
    ServiceRequestSerializer,
)

QUOTE_VALID_FOR = _timedelta(days=7)


class RequestViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ServiceRequestSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = (
        ServiceRequest.objects.select_related("client", "service", "quote", "appointment")
        .prefetch_related("images")
        .all()
    )

    def get_queryset(self):
        expire_quotes()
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
                # Sin fecha indicada, la cotizacion vale una semana.
                "valid_until": payload.get("validUntil") or timezone.now() + QUOTE_VALID_FOR,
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
        # Si ya existia no se toca su ficha (ni siquiera el correo): cualquiera puede
        # escribir un telefono ajeno en el formulario publico.
        if client_created and data.get("ref"):
            # Llego por la invitacion de una amiga.
            referrer = Client.objects.filter(referral_code=data["ref"]).exclude(pk=client.pk).first()
            if referrer:
                client.referred_by = referrer
                client.save(update_fields=["referred_by"])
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
                inspiration=GalleryItem.objects.filter(
                    pk=data.get("inspirationId"), is_public=True
                ).first() if data.get("inspirationId") else None,
            )
            thread = MessageThread.objects.create(client=client, request=req)

            for f in images:
                processed = process_upload(f.read(), filename_hint=f.name)
                RequestImage.objects.create(
                    request=req, image=processed.content, mime=processed.mime,
                    width=processed.width, height=processed.height, size=processed.size,
                )

        auto_quoted = _auto_quote(tenant, req, has_photos=bool(images))

        # El signal `on_request_created` dispara las notificaciones (in-app + email + push).
        log_action(
            tenant=tenant, action="CREATE_PUBLIC_REQUEST", entity="ServiceRequest",
            entity_id=req.id, metadata={"client_id": client.id},
        )

        return Response(
            {
                "requestId": req.id,
                "autoQuoted": auto_quoted,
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
        expire_quotes()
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
        # Quien tiene el enlace no es necesariamente la duena de la ficha (alguien pudo
        # escribir su telefono): no se devuelven su correo, su telefono ni su apellido.
        data["client"] = {
            "fullName": req.client.full_name.split(" ")[0], "phoneE164": "", "email": None,
        }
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

        expire_quotes()
        req.refresh_from_db(fields=["status"])
        if s.validated_data["decision"] == "REJECT":
            if req.status == RequestStatus.REJECTED:
                return Response({"status": "REJECTED"})
            if req.status != RequestStatus.QUOTED:
                # Ya aceptada (con o sin cita) o vencida: no se deshace desde aqui.
                return _conflict(
                    "quote_closed", "Esta cotizacion ya no se puede rechazar. Escribele a tu manicuri."
                )
            with transaction.atomic():
                req.quote.rejected_at = timezone.now()
                req.quote.save(update_fields=["rejected_at"])
                req.status = RequestStatus.REJECTED
                req.save(update_fields=["status"])
            return Response({"status": "REJECTED"})

        if req.status == RequestStatus.ACCEPTED:
            # Doble toque o recarga: ya estaba aceptada.
            appt = Appointment.objects.filter(request=req).first()
            return Response({"status": "ACCEPTED", "appointmentId": appt.id if appt else None,
                             "needsSchedule": appt is None})
        if req.status != RequestStatus.QUOTED:
            return Response(
                {"detail": "Esta cotizacion ya no esta disponible. Escribele a tu manicuri.",
                 "code": "quote_closed"},
                status=status.HTTP_409_CONFLICT,
            )

        # La hora: la que elige ahora, o la que pidio al enviar la solicitud. Nunca se
        # inventa una: si no hay hora valida la clienta escoge otra o acepta sin hora
        # (`coordinate`) y la manicuri la agenda despues.
        from datetime import timedelta

        from rest_framework.exceptions import ValidationError

        data = s.validated_data
        chosen = data.get("slot") or req.requested_slot
        duration = req.service.duration_min if req.service_id else 60
        coordinate = bool(data.get("coordinate"))
        if not coordinate:
            if not chosen:
                return _conflict("needs_slot", "Elige el dia y la hora de tu cita.")
            if chosen <= timezone.now():
                return _conflict("needs_slot", "La fecha que pediste ya paso. Elige otra hora.")
        slot_ok = not coordinate

        appt = None
        try:
            with transaction.atomic():
                if slot_ok:
                    # Comprobar y crear bajo el mismo candado: dos clientas no se llevan
                    # la misma hora aunque acepten a la vez.
                    assert_slot_free(chosen, chosen + timedelta(minutes=duration))
                req.quote.accepted_at = timezone.now()
                req.quote.save(update_fields=["accepted_at"])
                req.status = RequestStatus.ACCEPTED
                if slot_ok:
                    req.requested_slot = chosen
                req.save(update_fields=["status", "requested_slot"])
                if slot_ok:
                    appt = Appointment.objects.create(
                        client=req.client,
                        service=req.service,
                        request=req,
                        start_at=chosen,
                        end_at=chosen + timedelta(minutes=duration),
                        status=AppointmentStatus.CONFIRMED,
                        price_final=req.quote.amount,
                        currency=req.quote.currency,
                    )
        except ValidationError:
            return _conflict("slot_taken", "Esa hora ya no esta libre. Elige otra.")

        if appt:
            from apps.notifications.tasks import schedule_appointment_reminder
            job = schedule_appointment_reminder(appt.id, appt.start_at)
            if job:
                Appointment.objects.filter(pk=appt.pk).update(reminder_job_id=job)

        log_action(
            tenant=connection.tenant, action="ACCEPT_QUOTE", entity="ServiceRequest",
            entity_id=req.id, metadata={"appointmentId": appt.id if appt else None},
        )
        return Response({"status": "ACCEPTED", "appointmentId": appt.id if appt else None,
                         "needsSchedule": appt is None})


class PublicSlotsView(APIView):
    """Horas libres de un dia, para que la clienta elija sin adivinar."""

    permission_classes = [AllowAny]
    throttle_scope = "public_read"

    def get(self, request, slug: str):
        from datetime import date as date_cls

        from apps.availability.models import AvailabilityWindow
        from apps.availability.services import free_slots
        from apps.services.models import Service

        if connection.tenant.schema_name != slug:  # type: ignore[attr-defined]
            return Response({"detail": "Manicuri no encontrada"}, status=404)
        try:
            day = date_cls.fromisoformat(request.query_params.get("date", ""))
        except ValueError:
            return Response({"detail": "Fecha invalida", "code": "invalid_date"}, status=400)
        duration = 60
        service_id = request.query_params.get("serviceId")
        if service_id and service_id.isdigit():
            svc = Service.objects.filter(pk=int(service_id), active=True).first()
            duration = svc.duration_min if svc else 60
        return Response({
            "date": day.isoformat(),
            "durationMin": duration,
            # Sin horario configurado no se ofrecen horas: se coordina con la manicuri.
            "hasSchedule": AvailabilityWindow.objects.exists(),
            "slots": [s.isoformat() for s in free_slots(day, duration)],
        })


def _conflict(code: str, detail: str) -> Response:
    return Response({"detail": detail, "code": code}, status=status.HTTP_409_CONFLICT)


def _auto_quote(tenant, req: ServiceRequest, has_photos: bool) -> bool:
    """Cotiza sola una solicitud de precio fijo, si el salon lo activo.

    Solo cuando no hay nada que valorar: un servicio con precio en la moneda del salon y
    ninguna foto ni diseno de referencia. Lo demas sigue pasando por la manicuri.
    """
    if not tenant.auto_quote or not req.service_id or has_photos or req.inspiration_id:
        return False
    price = getattr(req.service, f"price_{tenant.default_currency.lower()}", None)
    if not price:
        return False
    Quote.objects.create(
        request=req, amount=price, currency=tenant.default_currency,
        message=f"Precio de {req.service.name}. Acepta y elige tu hora.",
        valid_until=timezone.now() + QUOTE_VALID_FOR, sent_at=timezone.now(),
    )
    req.status = RequestStatus.QUOTED
    req.save(update_fields=["status"])
    return True


def expire_quotes() -> None:
    """Las cotizaciones que pasaron su fecha de validez sin respuesta quedan vencidas."""
    ServiceRequest.objects.filter(
        status=RequestStatus.QUOTED, quote__valid_until__lt=timezone.now()
    ).update(status=RequestStatus.EXPIRED)


def _resolve_public_client(data):
    """Quien llama a la API publica de la clienta.

    Devuelve (client, known, tokens): `client` solo si trae su llave personal (acceso
    completo); `known` es la clienta aunque solo se la reconozca por una solicitud hecha
    desde ese telefono (sirve para acciones sin datos sensibles, como la lista de espera).
    """
    key = data.get("clientKey")
    tokens = data.get("requestTokens") or []
    if not isinstance(tokens, list):
        tokens = []
    tokens = [t for t in tokens if isinstance(t, str)][:50]
    client = None
    if isinstance(key, str) and key:
        client = Client.objects.filter(access_token=key).first()
    known = client
    if not known and tokens:
        req = ServiceRequest.objects.select_related("client").filter(public_token__in=tokens).first()
        known = req.client if req else None
    return client, known, tokens


def _birthday_soon(birthday, today) -> bool:
    """Cumple dentro de los proximos 7 dias o fue en los ultimos 3."""
    if not birthday:
        return False
    for year in (today.year - 1, today.year, today.year + 1):
        try:
            d = birthday.replace(year=year)
        except ValueError:  # 29 de febrero
            d = birthday.replace(year=year, day=28)
        if -3 <= (d - today).days <= 7:
            return True
    return False


class PublicBirthdayView(APIView):
    """POST /api/public/me/birthday/ {clientKey, month, day}: la clienta dice su cumpleanos."""

    permission_classes = [AllowAny]
    throttle_scope = "public_write"

    def post(self, request):
        import datetime

        client, _, _ = _resolve_public_client(request.data)
        if not client:
            return Response({"detail": "Necesitas tu enlace personal"}, status=403)
        try:
            # Ano bisiesto fijo: solo importan el dia y el mes.
            birthday = datetime.date(2000, int(request.data.get("month")), int(request.data.get("day")))
        except (TypeError, ValueError):
            return Response({"detail": "Fecha no valida"}, status=400)
        client.birthday = birthday
        client.save(update_fields=["birthday"])
        return Response({"birthday": birthday.strftime("%m-%d")})


class PublicWaitlistView(APIView):
    """POST /api/public/me/waitlist/ {clientKey|requestTokens, join, note?}."""

    permission_classes = [AllowAny]
    throttle_scope = "public_write"

    def post(self, request):
        from apps.engagement.models import WaitlistEntry

        _, known, _ = _resolve_public_client(request.data)
        if not known:
            return Response({"detail": "Primero pide una cita desde este telefono"}, status=403)
        if request.data.get("join"):
            note = str(request.data.get("note") or "")[:160]
            WaitlistEntry.objects.update_or_create(client=known, defaults={"note": note})
            return Response({"joined": True})
        WaitlistEntry.objects.filter(client=known).delete()
        return Response({"joined": False})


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
        from apps.engagement.models import WaitlistEntry

        tenant = connection.tenant  # type: ignore[attr-defined]
        client, known, tokens = _resolve_public_client(request.data)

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
        appts = list(appts.order_by("-start_at")[:100])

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
                "photo": a.result_photo.name if a.result_photo else None,
                "serviceId": a.service_id,
                "clientConfirmedAt": a.client_confirmed_at,
                "canChange": _client_can_change(tenant, a),
            }

        now = timezone.now()
        today = timezone.localdate()
        extra = None
        if client:
            done = [
                a for a in appts
                if a.status == AppointmentStatus.COMPLETED and a.start_at <= now
            ]
            last_visit = max((a.start_at for a in done), default=None)
            has_upcoming = any(
                a.start_at > now
                and a.status in (AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED)
                for a in appts
            )
            days = (now - last_visit).days if last_visit else None
            extra = {
                "birthday": client.birthday.strftime("%m-%d") if client.birthday else None,
                "birthdayWeek": _birthday_soon(client.birthday, today),
                "referralCode": client.ensure_referral_code(),
                "referredCount": client.referrals.count(),
                "daysSinceLastVisit": days,
                "retouchDue": bool(
                    days is not None and days >= tenant.retouch_days and not has_upcoming
                ),
            }
        # La lista de espera funciona tambien para un telefono sin enlace personal.
        entry = WaitlistEntry.objects.filter(client=known).first() if known else None
        offer = entry.offered_start_at if entry and entry.offered_start_at else None
        # El hueco deja de ofrecerse si ya paso o si alguien volvio a ocuparlo.
        if offer and (
            offer <= now
            or Appointment.objects.filter(
                start_at=offer, status__in=["PENDING", "CONFIRMED"]
            ).exists()
        ):
            offer = None
        waitlist = {
            "canJoin": known is not None,
            "joined": entry is not None,
            "offerStartAt": offer,
        }

        return Response({
            "full": client is not None,
            "client": {
                "fullName": client.full_name,
                "loyaltyPoints": client.loyalty_points,
                **extra,
            } if client else None,
            "loyalty": {
                "every": tenant.loyalty_every,
                "discount": tenant.loyalty_discount,
                "birthdayDiscount": tenant.birthday_discount,
                "referralPoints": tenant.referral_points,
                "retouchDays": tenant.retouch_days,
            },
            "waitlist": waitlist,
            "appointments": [appt_data(a) for a in appts],
            "requests": [req_data(r) for r in reqs.order_by("-created_at")[:100]],
        })


def _client_can_change(tenant, appt: Appointment) -> bool:
    """La clienta puede cancelar o mover su cita si falta el aviso minimo del salon."""
    if appt.status not in (AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED) or appt.paid_at:
        return False
    return appt.start_at - timezone.now() >= _timedelta(hours=tenant.cancel_hours)


class PublicAppointmentActionView(APIView):
    """POST /api/public/me/appointments/<id>/<confirm|cancel|reschedule>/.

    Body: {clientKey?, requestTokens?, slot?}. La cita tiene que ser de quien llama: de la
    clienta de la llave personal, o de una solicitud hecha desde ese telefono.
    """

    permission_classes = [AllowAny]
    throttle_scope = "public_write"

    def post(self, request, pk: int, action: str):
        from rest_framework.exceptions import ValidationError

        from apps.availability.services import assert_slot_free
        from apps.engagement.models import WaitlistEntry
        from apps.notifications.models import EventType
        from apps.notifications.signals import notify_staff, when_text

        tenant = connection.tenant  # type: ignore[attr-defined]
        client, _, tokens = _resolve_public_client(request.data)
        qs = Appointment.objects.select_related("client", "service", "request")
        if client:
            qs = qs.filter(client=client)
        elif tokens:
            qs = qs.filter(request__public_token__in=tokens)
        else:
            qs = qs.none()
        appt = qs.filter(pk=pk).first()
        if not appt:
            return Response({"detail": "Cita no encontrada", "code": "not_found"}, status=404)

        name = appt.client.full_name
        link = f"{settings.WEB_PUBLIC_URL}/agenda"
        active = appt.status in (AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED)
        if not active or appt.start_at <= timezone.now():
            return Response(
                {"detail": "Esta cita ya no se puede cambiar", "code": "closed"}, status=409
            )

        if action == "confirm":
            if not appt.client_confirmed_at:
                appt.client_confirmed_at = timezone.now()
                Appointment.objects.filter(pk=appt.pk).update(
                    client_confirmed_at=appt.client_confirmed_at
                )
                notify_staff(
                    EventType.APPOINTMENT_CONFIRMED, f"{name} confirmo que va",
                    f"Cita del {when_text(appt.start_at)}.", link, {"appointmentId": appt.id},
                )
            return Response({"clientConfirmedAt": appt.client_confirmed_at})

        if not _client_can_change(tenant, appt):
            return Response(
                {
                    "detail": f"Faltan menos de {tenant.cancel_hours} horas para tu cita. "
                              "Escribele a tu manicuri para cambiarla.",
                    "code": "too_late",
                },
                status=409,
            )

        if action == "cancel":
            old = appt.start_at
            # Sin pasar por save(): el aviso de "te cancelaron" es para cuando cancela el salon.
            Appointment.objects.filter(pk=appt.pk).update(status=AppointmentStatus.CANCELLED)
            WaitlistEntry.objects.exclude(client_id=appt.client_id).update(
                offered_start_at=old, offered_at=timezone.now()
            )
            notify_staff(
                EventType.APPOINTMENT_CANCELLED, f"{name} cancelo su cita",
                f"Era el {when_text(old)}. La hora quedo libre.", link, {"appointmentId": appt.id},
            )
            log_action(tenant=tenant, action="CLIENT_CANCEL", entity="Appointment", entity_id=appt.id)
            return Response({"status": AppointmentStatus.CANCELLED})

        if action == "reschedule":
            s = DecisionSerializer(data={"decision": "ACCEPT", "slot": request.data.get("slot")})
            s.is_valid(raise_exception=True)
            start = s.validated_data.get("slot")
            if not start or start <= timezone.now():
                return Response({"detail": "Elige el dia y la hora.", "code": "needs_slot"}, status=409)
            end = start + (appt.end_at - appt.start_at)
            old = appt.start_at
            try:
                with transaction.atomic():
                    assert_slot_free(start, end, ignore_appointment_id=appt.id)
                    Appointment.objects.filter(pk=appt.pk).update(
                        start_at=start, end_at=end, client_confirmed_at=None
                    )
            except ValidationError:
                return Response(
                    {"detail": "Esa hora ya no esta libre. Elige otra.", "code": "slot_taken"},
                    status=409,
                )
            WaitlistEntry.objects.exclude(client_id=appt.client_id).update(
                offered_start_at=old, offered_at=timezone.now()
            )
            notify_staff(
                EventType.APPOINTMENT_RESCHEDULED, f"{name} cambio su cita",
                f"Del {when_text(old)} al {when_text(start)}.", link, {"appointmentId": appt.id},
            )
            log_action(tenant=tenant, action="CLIENT_RESCHEDULE", entity="Appointment", entity_id=appt.id)
            return Response({"startAt": start, "endAt": end})

        return Response({"detail": "Accion no valida"}, status=404)
