# Manicuba

Plataforma SaaS **multi-tenant** para manicuris cubanas: gestiona clientas, recibe
solicitudes con fotos de inspiracion desde un enlace publico y envia cotizaciones por
WhatsApp, Telegram, correo, SMS o chat in-app. Multi-moneda **CUP / MLC / USD**.

**Stack**

- Backend: **Django 5 + Django REST Framework**, multi-tenant con **django-tenants**
  (schema de Postgres por manicuri), Celery para jobs, Channels para WebSocket, Pillow
  para procesar fotos, django-storages para S3/R2 opcional.
- Frontend: **Next.js 15** como **PWA instalable** (iOS "Añadir a pantalla de inicio"),
  Tailwind + lucide-react, dark mode.
- Auth: **djangorestframework-simplejwt** (access + refresh rotando).

## Estructura

```
server/     Django + DRF (API + Channels + Celery)
web/        Next.js PWA
deploy/     nginx, systemd units
docker-compose.yml        Postgres + Redis en 5433/6380
```

## Arranque rapido (dev)

```bash
# 1. Infra
docker compose up -d

# 2. Backend
cd server
python -m venv .venv && source .venv/bin/activate
pip install -e '.[dev]'              # o `uv sync`
cp .env.example .env
python manage.py migrate_schemas --shared      # schema public
python manage.py seed_demo                      # crea tenant salon-demo + servicios
python manage.py migrate_schemas                # migra schemas tenant
python manage.py runserver 0.0.0.0:8000

# En otras terminales:
celery -A manicuba worker -l info
celery -A manicuba beat -l info

# 3. Frontend
cd ../web
cp .env.example .env
pnpm install
pnpm dev
```

Credenciales del tenant demo:
- Enlace publico: <http://salon-demo.lvh.me:3000/agendar>
- Dashboard: <http://salon-demo.lvh.me:3000/login> — `demo@manicuba.app` / `manicuba123`

> `lvh.me` apunta a `127.0.0.1` por defecto, asi funcionan los subdominios sin tocar
> `/etc/hosts`. En producción el patron es `salon-demo.manicuba.app`.

## Flujo principal

1. La manicuri se registra en `manicuba.app/registro` → se crea Tenant + Domain + User
   OWNER + schema de Postgres propio.
2. Comparte el enlace `salon-demo.manicuba.app/agendar`.
3. La clienta envia la solicitud con hasta 5 fotos de inspiracion → Pillow las optimiza
   (WebP 82q, redim 1600 max) y las guarda en `MEDIA_ROOT` o S3 segun `STORAGE_DRIVER`.
4. La manicuri cotiza desde el dashboard (monto + moneda + mensaje + vigencia). Un boton
   abre WhatsApp/Telegram/correo/SMS con el link `/r/<token>` prellenado.
5. La clienta abre `/r/<token>`, acepta → se crea `Appointment` validando contra
   `AvailabilityService.assert_slot_free` y usando la duracion del servicio.
6. 24h antes de la cita, Celery dispara el recordatorio por correo.

## PWA instalable

El `web/` ya trae `manifest.json`, `apple-mobile-web-app-*`, `theme-color` y un service
worker que cachea el shell + fotos (`cache-first` en `/files/*`,
`stale-while-revalidate` en el shell). En iOS: Safari → Compartir → "Añadir a pantalla
de inicio" y abre en pantalla completa.

## Multi-tenant + dominios

| Entorno | Landing       | Tenant                            |
|---------|---------------|------------------------------------|
| Dev     | `lvh.me:3000` | `salon-demo.lvh.me:3000` (y `:8000` para la API) |
| Prod    | `manicuba.app`| `salon-demo.manicuba.app`          |

`django-tenants` elige el schema por `Host` header; nginx pasa el host intacto
(`proxy_set_header Host $host;`). Cada subdominio es una PWA independiente (permite
personalizar manifest por tenant).

## Tests

```bash
cd server && pytest
```

Suite incluida: `test_phone` (normalizacion E.164 cubana) y `test_slot_calculator`
(reglas de reserva al aceptar). Mas tests se agregan segun se estabilicen los flujos.

## Despliegue en VPS ("mismo stack Brasender")

Archivos en `deploy/`:

- `nginx.conf` — virtual host `*.manicuba.app`, HTTPS por Certbot.
- `gunicorn.service` — Django HTTP (`:8000`).
- `daphne.service` — WebSocket (`:8001`).
- `celery.service` + `celery-beat.service`.

Pasos resumidos:
```bash
# en el VPS:
useradd -m -s /bin/bash manicuba
sudo -u manicuba git clone <repo> /srv/manicuba
sudo -u manicuba python3.12 -m venv /srv/manicuba/.venv
/srv/manicuba/.venv/bin/pip install -e '/srv/manicuba/server'
cp /srv/manicuba/deploy/*.service /etc/systemd/system/
cp /srv/manicuba/deploy/nginx.conf /etc/nginx/sites-available/manicuba
ln -s /etc/nginx/sites-available/manicuba /etc/nginx/sites-enabled/
certbot --nginx -d manicuba.app -d '*.manicuba.app'
systemctl enable --now gunicorn daphne celery celery-beat nginx
```

## Resolucion de problemas

- **`P1000: Authentication failed`**: hay otro Postgres en 5432 y Docker esta en 5433.
  Chequea `apps/api/.env` → `POSTGRES_PORT=5433`.
- **`EADDRINUSE :8000`**: otro proceso tiene el puerto, `fuser -k 8000/tcp`.
- **`channels_redis` falla al conectar**: Redis caido o apuntando a otro puerto;
  verifica `REDIS_URL`.
- **Nuevo tenant no abre en subdominio**: asegurate de que `Domain.domain` incluya el
  sufijo correcto (en dev `salon-demo.lvh.me`, en prod `salon-demo.manicuba.app`).

## Historial

La aplicacion estaba antes en NestJS + Next.js (branch inicial). Se migro a Django + DRF
para unificar stack con el resto de los repos. Todas las features se mantuvieron: el
flujo publico de cotizaciones, el chat in-app, los recordatorios 24h, la caja, las
plantillas, el modo "Disponible ahora", el backup JSON y la PWA.
