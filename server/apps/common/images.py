"""Procesamiento de las fotos que se suben.

- Mantiene orientacion EXIF y descarta el resto de metadatos (ubicacion incluida).
- Redimensiona a 1600 max (sin agrandar) y convierte a WebP calidad 82.
- El archivo se guarda con un nombre al azar dentro de la carpeta del salon: `/media/` se
  sirve sin sesion, asi que el nombre no puede ser adivinable ni cruzarse entre salones.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from io import BytesIO

from django.core.files.base import ContentFile
from django.db import connection
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

MAX_SIDE = 1600
WEBP_QUALITY = 82
MAX_BYTES = 12 * 1024 * 1024
# Una foto de 50 megapixeles ya es mas que cualquier camara de telefono; mas que eso es
# un archivo hecho para agotar la memoria del servidor.
Image.MAX_IMAGE_PIXELS = 50_000_000


@dataclass(frozen=True)
class ProcessedImage:
    content: ContentFile
    width: int
    height: int
    size: int
    mime: str = "image/webp"


def process_upload(raw: bytes, filename_hint: str = "") -> ProcessedImage:
    if len(raw) > MAX_BYTES:
        raise ValidationError({"detail": "La foto pesa demasiado (máximo 12 MB)."})
    try:
        with Image.open(BytesIO(raw)) as img:
            img = ImageOps.exif_transpose(img)
            img.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
            buf = BytesIO()
            img.convert("RGB").save(buf, format="WEBP", quality=WEBP_QUALITY, method=4)
            width, height = img.width, img.height
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        raise ValidationError({"detail": "Ese archivo no es una foto válida."}) from exc
    data = buf.getvalue()
    schema = getattr(connection, "schema_name", "public")
    return ProcessedImage(
        content=ContentFile(data, name=f"{schema}/{uuid.uuid4().hex}.webp"),
        width=width,
        height=height,
        size=len(data),
    )
