# ruff: noqa
"""Simulacion de un salon: se registra, recibe solicitudes, cotiza, las clientas responden
y se cobran las citas. Sirve para ver si el recorrido completo sigue funcionando despues
de un cambio. Solo usa la API, como lo haria la web.

Uso (con el servidor en marcha, desde la carpeta server):

    python scripts/simular.py                      # en tu PC (lvh.me)
    python scripts/simular.py --dominio localhost  # si usas *.localhost
    python scripts/simular.py --semilla 3          # otras decisiones al azar

Cada ejecucion crea un salon de prueba nuevo ("sim" + numeros). Es para desarrollo:
no la lances contra un servidor con salones reales.
"""
import argparse
import collections
import json
import random
import sys
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import requests

ap = argparse.ArgumentParser(description="Simula un salon con clientas inventadas.")
ap.add_argument("--api", default="http://127.0.0.1:8000", help="direccion del servidor")
ap.add_argument("--dominio", default="lvh.me", help="dominio base de los salones (lvh.me, localhost)")
ap.add_argument("--semilla", type=int, default=7, help="cambia las decisiones al azar")
args = ap.parse_args()

random.seed(args.semilla)
API = args.api.rstrip("/") + "/api"
BASE = args.dominio
HAV = ZoneInfo("America/Havana")
slug = "sim" + str(int(time.time()))[-6:]
log = collections.Counter(); notes = []
manual = collections.Counter()  # acciones que la manicuri hace a mano

def call(method, path, host, token=None, ip=None, **kw):
    h = {"Host": host}
    if token: h["Authorization"] = f"Bearer {token}"
    if ip: h["X-Forwarded-For"] = ip
    r = requests.request(method, API + path, headers=h, timeout=30, **kw)
    return r

# --- 1. La manicuri se registra y configura su salon -------------------------
r = call("POST", "/auth/register/", BASE, json={"businessName": "Salon Simulado", "slug": slug, "ownerName": "Leidy",
    "email": f"{slug}@x.com", "phone": "+5352009988", "password": "clave12345"})
assert r.status_code == 201, r.text
T = r.json()["tokens"]["accessToken"]; H = f"{slug}.{BASE}"
own = lambda m, p, **kw: call(m, p, H, T, **kw)
print("tenant tras registro:", {k: v for k, v in own("GET", "/tenant/").json().items() if k in ("defaultCurrency", "retouchDays", "loyaltyEvery")})
print("servicios iniciales:", len(own("GET", "/services/").json()), "| ventanas:", len(own("GET", "/availability/windows/").json()),
      "| consejos:", len(own("GET", "/care-tips/").json()), "| plantillas:", len(own("GET", "/quote-templates/").json()))
services = []
print("horario inicial:", [(w["dayOfWeek"], w["startTime"], w["endTime"]) for w in own("GET", "/availability/windows/").json()])
for name, dur, cup in [("Manicure basico", 45, 1500), ("Gel semipermanente", 75, 3500), ("Acrilicas con diseno", 120, 6000)]:
    r = own("POST", "/services/", json={"name": name, "durationMin": dur, "priceCUP": cup, "active": True}); manual["crear servicio"] += 1
    assert r.status_code == 201, r.text; services.append(r.json())
# --- 2. Llegan 40 solicitudes ------------------------------------------------
def slot(day, hour, minute=0):
    d = (datetime.now(HAV) + timedelta(days=day)).replace(hour=hour, minute=minute, second=0, microsecond=0)
    return d
phones = ["+53 5%07d" % random.randint(0, 9999999) for _ in range(34)]
people = [(f"Clienta {i+1}", phones[i]) for i in range(34)]
people += [("Clienta 1", phones[0].replace("+53 ", "")), ("Clienta 2 (otra vez)", phones[1].replace(" ", "")),  # repiten con otro formato
           ("Sin prefijo", "52345678"), ("Con guiones", "5-234-5679"), ("Fijo", "78123456"), ("Extranjera", "+1 305 555 0101")]
reqs = []
popular = [slot(3, 16), slot(5, 10)]  # horas que todas quieren
for i, (name, phone) in enumerate(people):
    svc = random.choice(services) if random.random() < 0.6 else None
    kind = random.random()
    when = None
    if kind < 0.25: when = random.choice(popular)                     # hora muy pedida
    elif kind < 0.5: when = slot(random.randint(2, 12), random.choice([9, 11, 14, 16]))
    elif kind < 0.58: when = slot(random.randint(2, 12), 20)           # fuera de horario
    elif kind < 0.64: when = slot(6 - datetime.now(HAV).weekday() if datetime.now(HAV).weekday() < 6 else 7, 11)  # domingo
    payload = {"fullName": name, "phone": phone, "description": random.choice(["Algo sencillo y elegante", "Quiero unas largas con brillo", "Para una boda el sabado", "No se, algo bonito"]),
               "consentContact": True}
    if svc: payload["serviceId"] = svc["id"]
    if when: payload["requestedSlot"] = when.astimezone(timezone.utc).isoformat()
    r = call("POST", f"/public/tenants/{slug}/requests/", H, ip=f"10.0.{i//200}.{i%200+1}", data={"payload": json.dumps(payload)})
    log[f"solicitud {r.status_code}"] += 1
    if r.status_code == 201: reqs.append({"token": r.json()["publicToken"], "svc": svc, "when": when, "name": name, "phone": phone})
    else: notes.append(f"solicitud rechazada ({name}, {phone}): {r.text[:140]}")
# Varias desde la misma IP (misma wifi / red movil compartida)
same_ip = collections.Counter()
for i in range(14):
    r = call("POST", f"/public/tenants/{slug}/requests/", H, ip="10.9.9.9", data={"payload": json.dumps({"fullName": f"Vecina {i}", "phone": "+53 59%06d" % i, "description": "Hola, quiero cita", "consentContact": True})})
    same_ip[r.status_code] += 1
print("14 solicitudes seguidas desde la misma red:", dict(same_ip))

clients = own("GET", "/clients/").json()
print("solicitudes aceptadas:", len(reqs), "| clientas creadas:", len(clients))
dups = collections.Counter(c["fullName"].split(" (")[0] for c in clients)
print("clientas duplicadas por formato de telefono:", {k: v for k, v in dups.items() if v > 1})
print("telefonos raros guardados:", [(c["fullName"], c.get("phoneE164")) for c in clients if c["fullName"] in ("Sin prefijo", "Con guiones", "Fijo", "Extranjera")])

# --- 3. La manicuri cotiza cada una -----------------------------------------
panel = own("GET", "/requests/").json()
bytoken = {p["publicToken"]: p for p in panel}
for q in reqs:
    p = bytoken[q["token"]]; q["id"] = p["id"]
    amount = (q["svc"]["priceCUP"] if q["svc"] else random.choice([2000, 4000, 5000]))
    r = own("POST", f"/requests/{p['id']}/quote/", json={"amount": amount, "currency": "CUP", "message": "Hola! Este es el precio."})
    manual["abrir solicitud, escribir precio y enviar cotizacion"] += 1
    manual["abrir WhatsApp y enviar el enlace a la clienta"] += 1
    log[f"cotizacion {r.status_code}"] += 1
print("campos de la solicitud en el panel:", sorted(panel[0].keys()))

# --- 4. Las clientas responden ----------------------------------------------
appts = 0
for q in reqs:
    x = random.random()
    if x < 0.15: q["res"] = "sin respuesta"; continue
    dec = "REJECT" if x < 0.28 else "ACCEPT"
    r = call("POST", f"/public/requests/{q['token']}/decision/", H, ip="10.1.0.%d" % random.randint(1, 250), json={"decision": dec})
    if dec == "REJECT": q["res"] = "rechaza"; continue
    if r.status_code == 200: q["res"] = "acepta a la primera"; appts += 1; continue
    code = r.json().get("code")
    if code not in ("needs_slot", "slot_taken"): q["res"] = "acepta pero falla"; q["err"] = r.text[:160]; continue
    # mira horas libres en los proximos dias y elige una; 1 de cada 5 prefiere coordinar
    if random.random() < 0.2:
        r = call("POST", f"/public/requests/{q['token']}/decision/", H, ip="10.1.1.1", json={"decision": "ACCEPT", "coordinate": True})
        q["res"] = "acepta y coordina despues" if r.status_code == 200 else "acepta pero falla"; q["err"] = r.text[:160]; continue
    picked = None
    for d in range(1, 10):
        day = (datetime.now(HAV) + timedelta(days=d)).date().isoformat()
        sl = call("GET", f"/public/tenants/{slug}/slots/?date={day}" + (f"&serviceId={q['svc']['id']}" if q["svc"] else ""), H, ip="10.1.2.%d" % random.randint(1, 250)).json()
        if sl["slots"]: picked = random.choice(sl["slots"]); break
    r = call("POST", f"/public/requests/{q['token']}/decision/", H, ip="10.1.3.1", json={"decision": "ACCEPT", "slot": picked})
    q["res"] = f"elige otra hora ({code})" if r.status_code == 200 else "acepta pero falla"; q["err"] = r.text[:160]
res = collections.Counter(q["res"] for q in reqs); print("respuestas:", dict(res))
fails = collections.Counter((("con hora" if q["when"] else "sin hora"), q["err"]) for q in reqs if q["res"] == "acepta pero falla")
for (k, e), n in fails.items(): print(f"  fallo al aceptar x{n} [{k}]: {e}")

# --- 5. Que citas se crearon -------------------------------------------------
A = own("GET", "/appointments/").json()
print("citas creadas:", len(A))
nodate = [q for q in reqs if q["res"] == "acepta" and not q["when"]]
print("aceptaron SIN haber pedido fecha:", len(nodate))
for a in A[:60]:
    st = datetime.fromisoformat(a["startAt"].replace("Z", "+00:00")).astimezone(HAV)
    a["_local"] = st
soon = [a for a in A if a["_local"] < datetime.now(HAV) + timedelta(hours=2)]
print("citas agendadas para dentro de ~1 hora (nadie eligio esa hora):", len(soon), [a["_local"].strftime("%a %H:%M") for a in soon][:6])
late = [a for a in A if a["_local"].hour >= 18 or a["_local"].hour < 9 or a["_local"].weekday() == 6]
print("citas fuera del horario 9-18 lun-sab:", len(late), [a["_local"].strftime("%a %H:%M") for a in late][:8])
print("estado inicial de las citas:", dict(collections.Counter(a["status"] for a in A)))

# --- 6. Dia a dia: cobrar, cancelar, no vino ---------------------------------
for a in A:
    x = random.random()
    if x < 0.12:
        r = own("PATCH", f"/appointments/{a['id']}/status/", json={"status": "CANCELLED"}); manual["cancelar cita"] += 1
    elif x < 0.2:
        r = own("PATCH", f"/appointments/{a['id']}/status/", json={"status": "NO_SHOW"}); manual["marcar que no vino"] += 1
    else:
        r = own("PATCH", f"/appointments/{a['id']}/payment/", json={"amountPaid": a.get("priceFinal") or 3000, "currency": "CUP", "paymentMethod": "CASH"}); manual["registrar cobro"] += 1
        if r.status_code != 200: notes.append("cobro: " + r.text[:150])
    log[f"cierre cita {r.status_code}"] += 1

# --- 7. Chat: preguntas tipicas ----------------------------------------------
qs = ["Hola, donde queda el salon?", "Cuanto dura el gel?", "Aceptan transferencia?", "Puedo ir con mi nina?", "A que hora abren?"]
for q in reqs[:12]:
    pub = call("GET", f"/public/requests/{q['token']}/", H, ip="10.2.0.1").json()
    th = (pub.get("thread") or {}).get("publicToken")
    if th:
        r = call("POST", f"/public/threads/{th}/messages/", H, ip="10.2.1.%d" % random.randint(1, 250), json={"body": random.choice(qs)})
        log[f"mensaje clienta {r.status_code}"] += 1; manual["responder pregunta frecuente a mano"] += 1

# --- 8. Como queda el panel --------------------------------------------------
N = own("GET", "/notifications/").json()
N = N if isinstance(N, list) else N.get("results", N.get("items", []))
print("avisos en la campana de la manicuri:", len(N), dict(collections.Counter(n.get("type") or n.get("kind") for n in N)))
print("para escribirles hoy:", json.dumps(own("GET", "/clients/reminders/").json())[:300])
rep = own("GET", "/cash/report/"); print("caja:", rep.status_code, rep.text[:300])
R2 = own("GET", "/clients/reminders/").json(); print("por agendar:", len(R2["toSchedule"]), "| cotizaciones esperando:", len(R2["quotesWaiting"]))
ts = R2["toSchedule"]
if ts:
    day = (datetime.now(HAV) + timedelta(days=3)).date().isoformat()
    sl = call("GET", f"/public/tenants/{slug}/slots/?date={day}", H).json()["slots"]
    st = datetime.fromisoformat(sl[0])
    r = own("POST", "/appointments/", json={"clientId": ts[0]["id"], "requestId": ts[0]["requestId"], "startAt": sl[0], "endAt": (st + timedelta(minutes=60)).isoformat(), "currency": "CUP"})
    print("manicuri agenda una pendiente:", r.status_code, r.text[:120] if r.status_code != 201 else "", "| quedan por agendar:", len(own("GET", "/clients/reminders/").json()["toSchedule"]))
pend = [p for p in own("GET", "/requests/").json() if p["status"] == "QUOTED"]
print("cotizaciones sin respuesta que quedan:", len(pend), "| vencimiento:", {(p.get("quote") or {}).get("validUntil") for p in pend})
print("\nACCIONES MANUALES DE LA MANICURI:"); [print(f"  {n:3d}  {k}") for k, n in manual.most_common()]
print("\nRESPUESTAS:", dict(log)); print("NOTAS:"); [print("  -", n) for n in notes[:12]]
print("salon de prueba creado:", slug)
fallos = [q for q in reqs if q.get("res") == "acepta pero falla"]
print("\nRESULTADO:", "BIEN, ninguna clienta recibio error al aceptar" if not fallos and not late else f"REVISAR: {len(fallos)} fallos al aceptar, {len(late)} citas fuera de horario")
sys.exit(1 if fallos or late else 0)
