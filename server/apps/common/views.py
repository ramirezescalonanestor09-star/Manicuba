from __future__ import annotations

import os
import time

from django.db import connection
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthView(APIView):
    """Health check publico. Sin throttling, sin auth."""

    permission_classes = [AllowAny]
    throttle_classes = []

    def get(self, request):
        db_ok = True
        try:
            with connection.cursor() as cur:
                cur.execute("SELECT 1")
                cur.fetchone()
        except Exception:
            db_ok = False
        return Response({"status": "ok" if db_ok else "degraded", "db": db_ok})


class DetailedHealthView(APIView):
    """Metricas operacionales para dimensionar el VPS.

    Devuelve carga de DB, Redis, Celery y procesos. Pensado para scrape de un
    dashboard interno o `curl http://.../api/health/detailed`.

    Abierto en desarrollo. En produccion responde 404 salvo que la peticion traiga la
    cabecera `X-Health-Token` con el valor de `HEALTH_TOKEN`: cada llamada consulta a
    Celery y expone datos internos, no puede quedar publica.
    """

    permission_classes = [AllowAny]
    throttle_classes = []

    def get(self, request):
        from django.conf import settings
        from django.utils.crypto import constant_time_compare

        token = getattr(settings, "HEALTH_TOKEN", "")
        given = request.headers.get("X-Health-Token", "")
        if not settings.DEBUG and not (token and constant_time_compare(given, token)):
            return Response({"detail": "No encontrado"}, status=404)
        return Response(
            {
                "db": _db_metrics(),
                "redis": _redis_metrics(),
                "celery": _celery_metrics(),
                "process": _process_metrics(),
            }
        )


def _db_metrics() -> dict:
    out: dict = {"ok": False}
    try:
        t0 = time.perf_counter()
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
            cur.fetchone()
            cur.execute("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()")
            active = cur.fetchone()[0]
            cur.execute("SHOW max_connections")
            max_conn = int(cur.fetchone()[0])
        out.update(
            {
                "ok": True,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                "connections_active": active,
                "connections_max": max_conn,
                "connections_pct": round(active / max_conn * 100, 1) if max_conn else None,
            }
        )
    except Exception as exc:
        out["error"] = str(exc)[:200]
    return out


def _redis_metrics() -> dict:
    try:
        import redis
        from django.conf import settings

        url = getattr(settings, "CELERY_BROKER_URL", None) or "redis://localhost:6379/0"
        r = redis.Redis.from_url(url, socket_connect_timeout=1)
        t0 = time.perf_counter()
        r.ping()
        info = r.info(section="memory")
        return {
            "ok": True,
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            "used_memory_human": info.get("used_memory_human"),
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:200]}


def _celery_metrics() -> dict:
    try:
        from manicuba.celery import app as celery_app

        insp = celery_app.control.inspect(timeout=1)
        active = insp.active() or {}
        reserved = insp.reserved() or {}
        active_count = sum(len(v) for v in active.values())
        reserved_count = sum(len(v) for v in reserved.values())
        return {
            "ok": True,
            "workers": list(active.keys()),
            "active_tasks": active_count,
            "reserved_tasks": reserved_count,
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:200]}


def _process_metrics() -> dict:
    out = {"pid": os.getpid()}
    try:
        with open("/proc/self/status") as f:
            for line in f:
                if line.startswith("VmRSS:"):
                    out["rss_kb"] = int(line.split()[1])
                elif line.startswith("Threads:"):
                    out["threads"] = int(line.split()[1])
        with open("/proc/loadavg") as f:
            parts = f.read().split()
            out["loadavg_1m"] = float(parts[0])
            out["loadavg_5m"] = float(parts[1])
    except Exception:
        pass
    return out
