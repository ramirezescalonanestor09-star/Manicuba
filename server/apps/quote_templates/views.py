from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated

from apps.common.permissions import IsTenantUser

from .models import QuoteTemplate
from .serializers import QuoteTemplateSerializer


class QuoteTemplateViewSet(viewsets.ModelViewSet):
    serializer_class = QuoteTemplateSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = QuoteTemplate.objects.all()
