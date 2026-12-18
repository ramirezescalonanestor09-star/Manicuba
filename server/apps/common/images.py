"""Procesamiento de imagenes equivalente a `sharp` del lado Node.

- Mantiene orientacion EXIF.
- Redimensiona a 1600 max (inside fit, sin agrandar).
- Convierte a WebP calidad 82.
"""
from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO

from django.core.files.base import ContentFile
from PIL import Image, ImageOps

MAX_SIDE = 1600
WEBP_QUALITY = 82


@dataclass(frozen=True)
class ProcessedImage:
    content: ContentFile
    width: int
    height: int
    size: int
    mime: str = "image/webp"


def process_upload(raw: bytes, filename_hint: str = "upload.webp") -> ProcessedImage:
    with Image.open(BytesIO(raw)) as img:
        img = ImageOps.exif_transpose(img)
        img.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
        buf = BytesIO()
        img.convert("RGB").save(buf, format="WEBP", quality=WEBP_QUALITY, method=4)
        data = buf.getvalue()
        return ProcessedImage(
            content=ContentFile(data, name=filename_hint.rsplit(".", 1)[0] + ".webp"),
            width=img.width,
            height=img.height,
            size=len(data),
        )
