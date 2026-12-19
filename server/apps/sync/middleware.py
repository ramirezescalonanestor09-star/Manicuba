"""Idempotencia para la cola sin conexion del telefono.

La app guarda los cambios hechos sin señal y los reenvia al volver internet. Si
un envio llego al servidor pero la respuesta se perdio, el telefono lo repite:
con la misma `Idempotency-Key` devolvemos la respuesta original en lugar de
aplicar el cambio dos veces.
"""
from __future__ import annotations

import re

from django.db import IntegrityError, connection, transaction
from django.http import HttpResponse

from .models import ProcessedRequest

KEY_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
UNSAFE = {"POST", "PATCH", "PUT", "DELETE"}


class IdempotencyMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        key = request.headers.get("Idempotency-Key", "")
        schema = getattr(connection, "schema_name", "public")
        if request.method not in UNSAFE or schema == "public" or not KEY_RE.match(key):
            return self.get_response(request)

        seen = ProcessedRequest.objects.filter(key=key).first()
        if seen:
            replay = HttpResponse(
                seen.content, status=seen.status_code, content_type=seen.content_type or None
            )
            replay["Idempotent-Replay"] = "true"
            return replay

        response = self.get_response(request)
        if 200 <= response.status_code < 300 and not getattr(response, "streaming", False):
            try:
                with transaction.atomic():
                    ProcessedRequest.objects.create(
                        key=key,
                        method=request.method,
                        path=request.path[:300],
                        status_code=response.status_code,
                        content=response.content.decode("utf-8", errors="replace"),
                        content_type=response.get("Content-Type", ""),
                    )
            except IntegrityError:
                pass  # otro envio identico gano la carrera; la respuesta es la misma
        return response
