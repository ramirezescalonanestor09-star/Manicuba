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
