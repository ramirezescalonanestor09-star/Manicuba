from django.db import transaction
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.permissions import IsTenantUser

from .models import AvailabilityException, AvailabilityWindow
from .serializers import AvailabilityExceptionSerializer, AvailabilityWindowSerializer


class WindowViewSet(viewsets.ModelViewSet):
    serializer_class = AvailabilityWindowSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = AvailabilityWindow.objects.all()

    @action(detail=False, methods=["put"])
    def replace(self, request):
        """Guarda el horario semanal completo de una vez (sustituye al anterior)."""
        rows = request.data if isinstance(request.data, list) else request.data.get("windows", [])
        s = AvailabilityWindowSerializer(data=rows, many=True)
        s.is_valid(raise_exception=True)
        for w in s.validated_data:
            if w["end_time"] <= w["start_time"]:
                return Response(
                    {"detail": "La hora de cierre debe ser después de la de apertura."}, status=400
                )
        with transaction.atomic():
            AvailabilityWindow.objects.all().delete()
            AvailabilityWindow.objects.bulk_create(
                AvailabilityWindow(**w) for w in s.validated_data
            )
        return Response(AvailabilityWindowSerializer(AvailabilityWindow.objects.all(), many=True).data)


class ExceptionViewSet(viewsets.ModelViewSet):
    serializer_class = AvailabilityExceptionSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = AvailabilityException.objects.all()
