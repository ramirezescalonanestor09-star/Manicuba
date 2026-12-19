from __future__ import annotations

from django.db.models import Q
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.permissions import IsTenantUser

from .models import Client
from .serializers import ClientSerializer


class ClientViewSet(viewsets.ModelViewSet):
    serializer_class = ClientSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = Client.objects.all()

    def get_queryset(self):
        qs = Client.objects.all()
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(
                Q(full_name__icontains=search)
                | Q(phone_e164__icontains=search)
                | Q(email__icontains=search)
            )
        return qs

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        """Todo lo de una clienta en un solo lugar: citas, solicitudes y totales."""
        from apps.appointments.serializers import AppointmentSerializer
        from apps.requests.serializers import ServiceRequestSerializer

        client = self.get_object()
        appointments = client.appointments.select_related("service", "client").order_by("-start_at")
        requests = (
            client.requests.select_related("service", "client", "quote")
            .prefetch_related("images")
            .order_by("-created_at")
        )
        paid: dict[str, float] = {}
        completed = 0
        last_visit = None
        for a in appointments:
            if a.status == "COMPLETED":
                completed += 1
                last_visit = last_visit or a.start_at
                if a.currency:
                    paid[a.currency] = paid.get(a.currency, 0) + float(
                        (a.amount_paid or 0) + (a.tip_amount or 0)
                    )
        return Response(
            {
                "client": ClientSerializer(client).data,
                # Para que la manicuri le envie su enlace personal ("Mis citas").
                "accessToken": client.ensure_access_token(),
                "referredCount": client.referrals.count(),
                "referredBy": client.referred_by.full_name if client.referred_by_id else None,
                "stats": {
                    "completedAppointments": completed,
                    "totalAppointments": len(appointments),
                    "totalRequests": len(requests),
                    "lastVisit": last_visit,
                    "paid": paid,
                },
                "appointments": AppointmentSerializer(appointments, many=True).data,
                "requests": ServiceRequestSerializer(requests, many=True).data,
            }
        )

    @action(detail=True, methods=["post"], url_path="reset-access")
    def reset_access(self, request, pk=None):
        """Renueva el enlace personal: el anterior deja de funcionar (telefono perdido)."""
        client = self.get_object()
        return Response({"accessToken": client.rotate_access_token()})

    @action(detail=False, methods=["get"])
    def reminders(self, request):
        """Clientas a las que conviene escribir: les toca retoque o cumplen pronto."""
        from django.db import connection
        from django.db.models import Max, Q
        from django.utils import timezone

        from apps.requests.views import _birthday_soon

        tenant = connection.tenant
        now = timezone.now()
        today = timezone.localdate()
        qs = Client.objects.annotate(
            last_visit=Max(
                "appointments__start_at",
                filter=Q(appointments__status="COMPLETED", appointments__start_at__lte=now),
            ),
            next_visit=Max(
                "appointments__start_at",
                filter=Q(appointments__status__in=["PENDING", "CONFIRMED"], appointments__start_at__gt=now),
            ),
        )
        retouch, birthdays = [], []
        for c in qs:
            base = {"id": c.id, "fullName": c.full_name, "phoneE164": c.phone_e164}
            if c.last_visit and not c.next_visit:
                days = (now - c.last_visit).days
                if tenant.retouch_days <= days <= tenant.retouch_days * 4:
                    retouch.append({**base, "daysSinceLastVisit": days})
            if _birthday_soon(c.birthday, today):
                birthdays.append({**base, "birthday": c.birthday.strftime("%m-%d")})
        retouch.sort(key=lambda r: r["daysSinceLastVisit"])
        return Response({
            "retouch": retouch,
            "birthdays": birthdays,
            "retouchDays": tenant.retouch_days,
            "birthdayDiscount": tenant.birthday_discount,
        })
