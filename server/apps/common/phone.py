"""Normalizacion E.164 con heuristica para numeros cubanos."""
from __future__ import annotations

import re

E164 = re.compile(r"^\+?[1-9]\d{6,14}$")


def normalize_phone(raw: str) -> str:
    trimmed = re.sub(r"[\s-]", "", raw.strip())
    if trimmed.startswith("+"):
        return trimmed
    if trimmed.startswith("00"):
        return "+" + trimmed[2:]
    # En Cuba todos los numeros tienen 8 digitos: moviles (5x, 6x) y fijos con su codigo.
    if re.fullmatch(r"[2-7]\d{7}", trimmed):
        return "+53" + trimmed
    return "+" + trimmed if not trimmed.startswith("+") else trimmed


def is_valid_phone(raw: str) -> bool:
    return bool(E164.fullmatch(normalize_phone(raw)))
