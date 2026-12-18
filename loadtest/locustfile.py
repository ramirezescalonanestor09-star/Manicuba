"""Locust: simula carga realista sobre el flujo publico + dashboard.

Corre con:
  locust -f locustfile.py --host http://salon-demo.lvh.me:8000
"""
from __future__ import annotations

import io
import json
import random
import string

from locust import HttpUser, between, events, task

try:
    from PIL import Image

    HAS_PIL = True
except ImportError:
    HAS_PIL = False


SLUG = "salon-demo"
MANICURI_EMAIL = "demo@manicuba.app"
MANICURI_PASSWORD = "manicuba123"


def _tiny_jpeg(size: int = 400) -> bytes:
    """Genera una imagen JPEG sintetica del tamano pedido."""
    if HAS_PIL:
        img = Image.new("RGB", (size, size), color=(random.randint(0, 255), 100, 200))
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=70)
        return buf.getvalue()
    # Fallback: JPEG header + bytes random; el servidor lo va a rechazar como invalido
    # pero sirve para medir el ancho de banda.
    return b"\xff\xd8\xff\xe0" + bytes(random.getrandbits(8) for _ in range(size * size // 10))


def _random_phone() -> str:
    return "+535" + "".join(random.choices(string.digits, k=7))


class ClientaUser(HttpUser):
    """90%: una clienta que entra al perfil publico y pide cotizacion."""

    weight = 9
    wait_time = between(2, 6)
    public_token: str | None = None

    @task(5)
    def view_profile(self):
        self.client.get(f"/api/public/tenants/{SLUG}/", name="GET /public/tenants/:slug")

    @task(2)
    def create_request(self):
        payload = {
            "fullName": "Clienta " + "".join(random.choices(string.ascii_letters, k=5)),
            "phone": _random_phone(),
            "description": "Quiero algo lindo para la boda del sabado",
            "consentContact": True,
        }
        files = [
            ("images", (f"ref-{i}.jpg", _tiny_jpeg(400), "image/jpeg"))
            for i in range(random.randint(1, 3))
        ]
        with self.client.post(
            f"/api/public/tenants/{SLUG}/requests/",
            data={"payload": json.dumps(payload)},
            files=files,
            name="POST /public/tenants/:slug/requests",
            catch_response=True,
        ) as resp:
            if resp.status_code == 201:
                try:
                    self.public_token = resp.json().get("publicToken")
                    resp.success()
                except Exception:
                    resp.failure("body-not-json")
            elif resp.status_code == 429:
                resp.success()  # throttled, esperado bajo carga
            else:
                resp.failure(f"status={resp.status_code}")

    @task(3)
    def poll_status(self):
        if not self.public_token:
            return
        self.client.get(
            f"/api/public/requests/{self.public_token}/", name="GET /public/requests/:token"
        )


class ManicuristaUser(HttpUser):
    """10%: la manicuri usando su dashboard."""

    weight = 1
    wait_time = between(3, 10)
    access_token: str | None = None

    def on_start(self):
        r = self.client.post(
            "/api/auth/login",
            json={"email": MANICURI_EMAIL, "password": MANICURI_PASSWORD},
            name="POST /auth/login",
        )
        if r.ok:
            self.access_token = r.json()["tokens"]["accessToken"]

    def _auth(self) -> dict:
        return {"Authorization": f"Bearer {self.access_token}"} if self.access_token else {}

    @task(3)
    def list_requests(self):
        self.client.get("/api/requests", headers=self._auth(), name="GET /requests")

    @task(2)
    def list_appointments(self):
        self.client.get("/api/appointments", headers=self._auth(), name="GET /appointments")

    @task(1)
    def unread_count(self):
        self.client.get(
            "/api/notifications/unread-count",
            headers=self._auth(),
            name="GET /notifications/unread-count",
        )

    @task(1)
    def list_clients(self):
        self.client.get("/api/clients", headers=self._auth(), name="GET /clients")


@events.test_stop.add_listener
def on_stop(environment, **kwargs):  # noqa: D401
    env = environment
    print()
    print("=" * 60)
    print("RESUMEN")
    print("=" * 60)
    print(f"Peticiones totales : {env.stats.total.num_requests}")
    print(f"Fallos             : {env.stats.total.num_failures}")
    print(f"RPS promedio       : {env.stats.total.current_rps:.1f}")
    print(f"Latencia p50 (ms)  : {env.stats.total.get_response_time_percentile(0.5)}")
    print(f"Latencia p95 (ms)  : {env.stats.total.get_response_time_percentile(0.95)}")
    print(f"Latencia p99 (ms)  : {env.stats.total.get_response_time_percentile(0.99)}")
