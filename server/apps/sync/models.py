"""Registro de envios ya procesados, para que la cola sin conexion sea repetible."""
from django.db import models


class ProcessedRequest(models.Model):
    key = models.CharField(max_length=64, unique=True)
    method = models.CharField(max_length=10)
    path = models.CharField(max_length=300)
    status_code = models.PositiveSmallIntegerField()
    content = models.TextField(blank=True)
    content_type = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
