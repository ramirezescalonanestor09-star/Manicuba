from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated

from apps.common.permissions import IsTenantUser

from .models import AvailabilityException, AvailabilityWindow
from .serializers import AvailabilityExceptionSerializer, AvailabilityWindowSerializer


class WindowViewSet(viewsets.ModelViewSet):
    serializer_class = AvailabilityWindowSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = AvailabilityWindow.objects.all()


class ExceptionViewSet(viewsets.ModelViewSet):
    serializer_class = AvailabilityExceptionSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = AvailabilityException.objects.all()
