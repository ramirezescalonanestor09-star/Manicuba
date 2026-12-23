"""Recorrido de reservas contra la API real: horas libres, aceptar, cambiar y cancelar."""
from __future__ import annotations

import json
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

HAV = ZoneInfo("America/Havana")
HOST_A = "pruebaa.localhost"
HOST_B = "pruebab.localhost"


def next_weekday(weekday: int, hour: int, minute: int = 0) -> datetime:
    """Proximo dia de la semana (0 = lunes) a esa hora de Cuba, al menos a 3 dias."""
    day = timezone.localdate() + timedelta(days=3)
    while day.weekday() != weekday:
        day += timedelta(days=1)
    return datetime.combine(day, time(hour, minute), tzinfo=HAV)


@pytest.fixture
def api():
    return APIClient(HTTP_HOST=HOST_A)


def session_for(user, host: str) -> APIClient:
    refresh = RefreshToken.for_user(user)
    refresh["sub"] = str(user.id)  # igual que el login: el estandar pide texto
    c = APIClient(HTTP_HOST=host)
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")
    return c


@pytest.fixture
def staff(owner):
    return session_for(owner, HOST_A)


def ask(api, phone="+5351110001", slot=None, service_id=None, name="Clienta Uno"):
    payload = {
        "fullName": name, "phone": phone, "description": "Algo sencillo", "consentContact": True,
        "requestedSlot": slot.isoformat() if slot else None, "serviceId": service_id,
    }
    r = api.post("/api/public/tenants/pruebaa/requests/", {"payload": json.dumps(payload)}, format="multipart")
    assert r.status_code == 201, r.content
    return r.json()


def quote(staff, request_id, amount=1500):
    r = staff.post(f"/api/requests/{request_id}/quote/", {"amount": amount, "currency": "CUP"}, format="json")
    assert r.status_code == 200, r.content


def decide(api, token, **body):
    return api.post(f"/api/public/requests/{token}/decision/", {"decision": "ACCEPT", **body}, format="json")


# --- horario -------------------------------------------------------------------------

def test_salon_nuevo_arranca_con_horario_y_servicios(salon):
    from apps.availability.models import AvailabilityWindow
    from apps.services.models import Service

    assert AvailabilityWindow.objects.count() == 6  # lunes a sabado
    assert Service.objects.count() >= 3


def test_horas_libres_respetan_horario_y_citas(salon, api, staff):
    tuesday = next_weekday(1, 10)
    r = api.get(f"/api/public/tenants/pruebaa/slots/?date={tuesday.date()}")
    slots = [datetime.fromisoformat(s) for s in r.json()["slots"]]
    assert r.json()["hasSchedule"] is True
    assert tuesday in slots
    assert all(9 <= s.astimezone(HAV).hour < 18 for s in slots)

    made = ask(api, slot=tuesday)
    quote(staff, made["requestId"])
    assert decide(api, made["publicToken"]).status_code == 200

    r = api.get(f"/api/public/tenants/pruebaa/slots/?date={tuesday.date()}")
    assert tuesday not in [datetime.fromisoformat(s) for s in r.json()["slots"]]


def test_domingo_cerrado(salon, api):
    sunday = next_weekday(6, 11)
    r = api.get(f"/api/public/tenants/pruebaa/slots/?date={sunday.date()}")
    assert r.json()["slots"] == []


# --- aceptar la cotizacion -----------------------------------------------------------

def test_aceptar_sin_hora_pide_elegirla_y_no_inventa_cita(salon, api, staff):
    from apps.appointments.models import Appointment

    made = ask(api)
    quote(staff, made["requestId"])
    r = decide(api, made["publicToken"])
    assert r.status_code == 409 and r.json()["code"] == "needs_slot"
    assert Appointment.objects.count() == 0

    r = decide(api, made["publicToken"], coordinate=True)
    assert r.status_code == 200 and r.json()["needsSchedule"] is True
    assert Appointment.objects.count() == 0


def test_dos_clientas_misma_hora_solo_una_la_obtiene(salon, api, staff):
    slot = next_weekday(2, 14)
    one = ask(api, phone="+5351110001", slot=slot)
    two = ask(api, phone="+5351110002", slot=slot, name="Clienta Dos")
    quote(staff, one["requestId"])
    quote(staff, two["requestId"])

    assert decide(api, one["publicToken"]).status_code == 200
    r = decide(api, two["publicToken"])
    assert r.status_code == 409 and r.json()["code"] == "slot_taken"

    other = slot + timedelta(hours=2)
    assert decide(api, two["publicToken"], slot=other.isoformat()).status_code == 200


def test_aceptar_fuera_de_horario_se_rechaza(salon, api, staff):
    made = ask(api, slot=next_weekday(6, 11))  # domingo
    quote(staff, made["requestId"])
    assert decide(api, made["publicToken"]).json()["code"] == "slot_taken"


def test_cotizacion_vencida_no_se_puede_aceptar(salon, api, staff):
    from apps.requests.models import Quote

    made = ask(api, slot=next_weekday(3, 10))
    quote(staff, made["requestId"])
    Quote.objects.update(valid_until=timezone.now() - timedelta(hours=1))
    r = decide(api, made["publicToken"])
    assert r.status_code == 409 and r.json()["code"] == "quote_closed"
    assert api.get(f"/api/public/requests/{made['publicToken']}/").json()["status"] == "EXPIRED"


# --- cotizacion automatica -----------------------------------------------------------

def test_cotizacion_automatica_solo_si_el_salon_la_activa(salon, api):
    from apps.services.models import Service

    service = Service.objects.first()
    service.price_cup = 1200
    service.save()

    assert ask(api, service_id=service.id)["autoQuoted"] is False

    type(salon).objects.filter(pk=salon.pk).update(auto_quote=True)
    made = ask(api, phone="+5351110009", service_id=service.id, name="Clienta Nueve")
    assert made["autoQuoted"] is True
    seen = api.get(f"/api/public/requests/{made['publicToken']}/").json()
    assert seen["status"] == "QUOTED" and seen["quote"]["amount"] == 1200


# --- la clienta gestiona su cita -----------------------------------------------------

def booked(api, staff, slot, phone="+5351110001", name="Clienta Uno"):
    made = ask(api, phone=phone, slot=slot, name=name)
    quote(staff, made["requestId"])
    appt_id = decide(api, made["publicToken"]).json()["appointmentId"]
    return made, appt_id


def test_clienta_confirma_cambia_y_cancela_su_cita(salon, api, staff):
    from apps.appointments.models import Appointment

    slot = next_weekday(4, 9)
    made, appt_id = booked(api, staff, slot)
    me = {"requestTokens": [made["publicToken"]]}
    base = f"/api/public/me/appointments/{appt_id}"

    assert api.post(f"{base}/confirm/", me, format="json").status_code == 200
    assert Appointment.objects.get(pk=appt_id).client_confirmed_at is not None

    new = slot + timedelta(hours=3)
    r = api.post(f"{base}/reschedule/", {**me, "slot": new.isoformat()}, format="json")
    assert r.status_code == 200
    appt = Appointment.objects.get(pk=appt_id)
    assert appt.start_at == new and appt.client_confirmed_at is None

    assert api.post(f"{base}/cancel/", me, format="json").status_code == 200
    assert Appointment.objects.get(pk=appt_id).status == "CANCELLED"


def test_nadie_toca_la_cita_de_otra_clienta(salon, api, staff):
    _, appt_id = booked(api, staff, next_weekday(4, 11))
    other = ask(api, phone="+5351110007", name="Otra")
    for who in ({"requestTokens": [other["publicToken"]]}, {"clientKey": "inventada"}, {}):
        r = api.post(f"/api/public/me/appointments/{appt_id}/cancel/", who, format="json")
        assert r.status_code == 404


def test_cancelar_con_poco_aviso_no_se_permite(salon, api, staff):
    from apps.appointments.models import Appointment

    made, appt_id = booked(api, staff, next_weekday(5, 10))
    Appointment.objects.filter(pk=appt_id).update(start_at=timezone.now() + timedelta(hours=2))
    r = api.post(
        f"/api/public/me/appointments/{appt_id}/cancel/",
        {"requestTokens": [made["publicToken"]]}, format="json",
    )
    assert r.status_code == 409 and r.json()["code"] == "too_late"


def test_cambiar_a_una_hora_ocupada_se_rechaza(salon, api, staff):
    slot = next_weekday(0, 10)
    booked(api, staff, slot)
    made, appt_id = booked(api, staff, slot + timedelta(hours=2), phone="+5351110002", name="Dos")
    r = api.post(
        f"/api/public/me/appointments/{appt_id}/reschedule/",
        {"requestTokens": [made["publicToken"]], "slot": slot.isoformat()}, format="json",
    )
    assert r.status_code == 409 and r.json()["code"] == "slot_taken"


# --- aislamiento entre salones -------------------------------------------------------

def test_sesion_de_un_salon_no_sirve_en_otro(salon, owner):
    assert session_for(owner, HOST_A).get("/api/clients/").status_code == 200
    c = session_for(owner, HOST_B)
    assert c.get("/api/clients/").status_code == 403
    assert c.get("/api/requests/").status_code == 403


def test_solicitud_de_un_salon_no_se_ve_desde_otro(salon, api):
    made = ask(api)
    other = APIClient(HTTP_HOST=HOST_B)
    assert other.get(f"/api/public/requests/{made['publicToken']}/").status_code == 404


# --- hallazgos de la auditoria -------------------------------------------------------

def test_no_se_puede_rechazar_despues_de_aceptar(salon, api, staff):
    from apps.appointments.models import Appointment

    made, appt_id = booked(api, staff, next_weekday(1, 15))
    r = api.post(f"/api/public/requests/{made['publicToken']}/decision/", {"decision": "REJECT"}, format="json")
    assert r.status_code == 409
    assert Appointment.objects.get(pk=appt_id).status == "CONFIRMED"


def test_telefono_ajeno_no_revela_ni_cambia_la_ficha(salon, api):
    from apps.clients.models import Client

    Client.objects.create(full_name="Maria Perez Gomez", phone_e164="+5351119999")
    payload = {
        "fullName": "Intrusa", "phone": "+5351119999", "description": "Hola que tal",
        "consentContact": True, "email": "intrusa@example.com",
    }
    r = api.post("/api/public/tenants/pruebaa/requests/", {"payload": json.dumps(payload)}, format="multipart")
    assert r.status_code == 201 and r.json()["clientKey"] is None
    assert Client.objects.get(phone_e164="+5351119999").email == ""
    seen = api.get(f"/api/public/requests/{r.json()['publicToken']}/").json()["client"]
    assert seen == {"fullName": "Maria", "phoneE164": "", "email": None}


def test_reactivar_cita_cancelada_comprueba_que_la_hora_siga_libre(salon, api, staff):
    slot = next_weekday(2, 9)
    _, first = booked(api, staff, slot)
    assert staff.patch(f"/api/appointments/{first}/status/", {"status": "CANCELLED"}, format="json").status_code == 200
    booked(api, staff, slot, phone="+5351110002", name="Dos")
    r = staff.patch(f"/api/appointments/{first}/status/", {"status": "CONFIRMED"}, format="json")
    assert r.status_code == 400


def test_archivo_que_no_es_foto_se_rechaza_sin_crear_nada(salon, api):
    from django.core.files.uploadedfile import SimpleUploadedFile

    from apps.requests.models import ServiceRequest

    payload = {"fullName": "Ana", "phone": "+5351118888", "description": "Con adjunto", "consentContact": True}
    fake = SimpleUploadedFile("foto.jpg", b"esto no es una imagen", content_type="image/jpeg")
    r = api.post(
        "/api/public/tenants/pruebaa/requests/",
        {"payload": json.dumps(payload), "images": [fake]}, format="multipart",
    )
    assert r.status_code == 400
    assert ServiceRequest.objects.count() == 0


def test_foto_se_guarda_con_nombre_al_azar_en_la_carpeta_del_salon(salon):
    from io import BytesIO

    from PIL import Image

    from apps.common.images import process_upload

    buf = BytesIO()
    Image.new("RGB", (3000, 2000), "pink").save(buf, format="JPEG")
    out = process_upload(buf.getvalue(), filename_hint="IMG_0001.jpg")
    assert out.content.name.startswith("pruebaa/") and "IMG_0001" not in out.content.name
    assert max(out.width, out.height) == 1600


def test_marcar_notificacion_como_leida(salon, api, staff):
    ask(api)
    rows = staff.get("/api/notifications/").json()
    assert rows, "la solicitud nueva debe avisar a la manicuri"
    assert staff.patch(f"/api/notifications/{rows[0]['id']}/read/").status_code == 200
    assert staff.get("/api/notifications/unread-count/").json()["count"] == len(rows) - 1


def test_entrar_tiene_limite_de_intentos(salon):
    c = APIClient(HTTP_HOST=HOST_A)
    codes = [
        c.post("/api/auth/login/", {"email": "pruebaa@example.com", "password": "mala"}, format="json").status_code
        for _ in range(12)
    ]
    assert codes[0] == 401 and codes[-1] == 429


def test_horario_se_guarda_completo_y_valida_horas(salon, staff):
    from apps.availability.models import AvailabilityWindow

    week = [{"dayOfWeek": 1, "startTime": "09:00", "endTime": "12:00"},
            {"dayOfWeek": 1, "startTime": "13:00", "endTime": "17:00"}]
    assert staff.put("/api/availability/windows/replace/", week, format="json").status_code == 200
    assert AvailabilityWindow.objects.count() == 2
    bad = [{"dayOfWeek": 2, "startTime": "18:00", "endTime": "09:00"}]
    assert staff.put("/api/availability/windows/replace/", bad, format="json").status_code == 400
    assert AvailabilityWindow.objects.count() == 2
