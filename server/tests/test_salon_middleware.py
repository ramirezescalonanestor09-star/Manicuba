"""Pistas para elegir el salon sin subdominio (sin base de datos)."""
import base64
import json

from django.test import RequestFactory

from apps.tenants.middleware import _SLUG_PATH, _TOKEN_PATH, _jwt_tenant_id


def _bearer(payload: dict) -> str:
    body = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    return f"Bearer x.{body}.firma"


def test_slug_in_public_path():
    assert _SLUG_PATH.match("/api/public/tenants/salon-demo/requests/").group(1) == "salon-demo"
    assert _SLUG_PATH.match("/api/public/me/") is None


def test_token_prefix_in_public_links():
    assert _TOKEN_PATH.match("/api/public/requests/s12.AbC-_d/").group(1) == "12"
    assert _TOKEN_PATH.match("/api/public/threads/s3.xyz/messages/").group(1) == "3"
    # Enlaces antiguos, sin prefijo: no se confunden.
    assert _TOKEN_PATH.match("/api/public/requests/s12AbCdEf/") is None


def test_jwt_tenant_hint():
    rf = RequestFactory()
    assert _jwt_tenant_id(rf.get("/", HTTP_AUTHORIZATION=_bearer({"tid": "7"}))) == 7
    assert _jwt_tenant_id(rf.get("/", HTTP_AUTHORIZATION=_bearer({"tid": ""}))) is None
    assert _jwt_tenant_id(rf.get("/", HTTP_AUTHORIZATION="Bearer basura")) is None
    assert _jwt_tenant_id(rf.get("/")) is None
