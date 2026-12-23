# Load testing

Simula carga realista sobre Manicuba para medir cuanto aguanta tu VPS antes de
degradarse. Usa [Locust](https://locust.io/), que corre en Python puro.

## Instalacion

```bash
cd loadtest
python3 -m venv .venv && . .venv/bin/activate
pip install 'locust>=2.31,<3'
```

## Como correrlo

Primero asegurate de tener `salon-demo` y algunas clientas semilla (ver
`server/apps/tenants/management/commands/seed_demo.py`). Despues:

```bash
# UI web en http://localhost:8089
locust -f locustfile.py --host http://salon-demo.lvh.me:8000

# Headless: 50 usuarios virtuales en 30s, duracion 2 min
locust -f locustfile.py --host http://salon-demo.lvh.me:8000 \
       --users 50 --spawn-rate 2 --run-time 2m --headless
```

## Que mide

- **ManicuristaUser** (10%): login, abrir dashboard, listar solicitudes,
  cotizar; simula a la operadora trabajando.
- **ClientaUser** (90%): entra al perfil publico, abre el formulario de
  cotizacion y envia una solicitud con 1-3 fotos sinteticas; luego abre el
  link de seguimiento y espera actualizaciones.

Mientras corre, abre en otra terminal:

```bash
watch -n 2 'curl -s http://localhost:8000/api/health/detailed/ | python -m json.tool'
```

para ver evolucion de DB connections, Celery queue y load average.
