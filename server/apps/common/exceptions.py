"""Exception handler global para DRF.

Mapea tanto excepciones de DRF como `IntegrityError`/`ValidationError` a una
estructura consistente `{detail, code, errors?}`. Evita filtrar mensajes
internos cuando hay errores no esperados (500).
"""
from __future__ import annotations

import logging

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger(__name__)


def manicuba_exception_handler(exc: Exception, context) -> Response | None:
    response = exception_handler(exc, context)
    if response is not None:
        if isinstance(response.data, dict) and "detail" not in response.data:
            response.data = {
                "detail": "Datos inválidos",
                "code": "validation_error",
                "errors": response.data,
            }
        elif isinstance(response.data, list):
            response.data = {
                "detail": "Datos inválidos",
                "code": "validation_error",
                "errors": response.data,
            }
        return response

    if isinstance(exc, DjangoValidationError):
        return Response(
            {"detail": "Datos inválidos", "code": "validation_error", "errors": exc.message_dict
             if hasattr(exc, "message_dict") else exc.messages},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if isinstance(exc, IntegrityError):
        return Response(
            {"detail": "Ya existe un registro con esos datos", "code": "conflict"},
            status=status.HTTP_409_CONFLICT,
        )

    logger.exception("Unhandled exception: %s", exc)
    return Response(
        {"detail": "Error interno", "code": "internal_error"},
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
