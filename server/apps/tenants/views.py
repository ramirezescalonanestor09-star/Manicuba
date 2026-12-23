from __future__ import annotations

from django.db import connection
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.permissions import IsTenantUser

from .models import Tenant
from .serializers import AvailableNowSerializer, TenantSerializer


def _current_tenant() -> Tenant:
    return connection.tenant  # type: ignore[attr-defined]


class TenantView(APIView):
    permission_classes = [IsAuthenticated, IsTenantUser]

    def get(self, request):
        return Response(TenantSerializer(_current_tenant()).data)

    def patch(self, request):
        serializer = TenantSerializer(_current_tenant(), data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class AvailableNowView(APIView):
    permission_classes = [IsAuthenticated, IsTenantUser]

    def post(self, request):
        s = AvailableNowSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        tenant = _current_tenant()
        tenant.available_now_until = s.validated_data["until"]
        tenant.available_now_note = s.validated_data.get("note", "") or ""
        tenant.save(update_fields=["available_now_until", "available_now_note"])
        return Response(TenantSerializer(tenant).data)


class BackupView(APIView):
    """Exporta JSON con todos los datos del tenant."""

    permission_classes = [IsAuthenticated, IsTenantUser]

    def get(self, request):
        from django.core import serializers as djs

        from apps.appointments.models import Appointment
        from apps.cash.models import Expense
        from apps.clients.models import Client
        from apps.gallery.models import GalleryItem
        from apps.quote_templates.models import QuoteTemplate
        from apps.requests.models import Quote, RequestImage, ServiceRequest
        from apps.services.models import Service

        data = {
            "exportedAt": connection.tenant.updated_at.isoformat() if hasattr(connection.tenant, "updated_at") else None,
            "tenant": TenantSerializer(_current_tenant()).data,
            "clients": djs.serialize("python", Client.objects.all()),
            "services": djs.serialize("python", Service.objects.all()),
            "requests": djs.serialize("python", ServiceRequest.objects.all()),
            "quotes": djs.serialize("python", Quote.objects.all()),
            "requestImages": djs.serialize("python", RequestImage.objects.all()),
            "appointments": djs.serialize("python", Appointment.objects.all()),
            "expenses": djs.serialize("python", Expense.objects.all()),
            "quoteTemplates": djs.serialize("python", QuoteTemplate.objects.all()),
            "gallery": djs.serialize("python", GalleryItem.objects.all()),
        }
        response = Response(data)
        response["Content-Disposition"] = 'attachment; filename="manicuba-backup.json"'
        return response
