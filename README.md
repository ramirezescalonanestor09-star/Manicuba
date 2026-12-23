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
- App de la clienta: <http://salon-demo.lvh.me:3000/m/salon-demo>
- Dashboard: <http://salon-demo.lvh.me:3000/login> — `demo@manicuba.app` / `manicuba123`

> Cada salon se atiende en su subdominio, tambien en la API: la web calcula la direccion
> (`web/lib/hosts.ts`) a partir del salon de la pagina o de la ruta. Al registrarse o entrar
> desde otra direccion, la manicuri es llevada a la de su salon (`/entrar`).
>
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

### Lo que hace la app instalada

- **Iconos y atajos**: iconos reales (192, 512, maskable, Apple) y atajos al mantener
  presionado el icono: Nueva cita, Solicitudes, Agenda de hoy (Android; iOS no los soporta).
- **Aviso de version nueva**: el service worker se registra como `/sw.js?v=<build>`.
  Tras un despliegue aparece "Hay una version nueva" y al aceptar se recarga. Fija
  `BUILD_ID` al construir (p. ej. el hash del commit); si no, se usa la hora del build.
- **Datos sin conexion**: cada lectura del panel se guarda en el telefono
  (`web/lib/offline-store.ts`). Sin senal se muestra lo guardado con el aviso
  "Sin conexion · actualizado hace X". Las citas vistas en la agenda se pueden abrir sin red.
- **Bandeja de salida**: pagos, gastos, cambios de estado y citas nuevas hechos sin senal
  quedan "pendientes de enviar" y salen solos al volver la conexion. Cada cambio lleva un
  `Idempotency-Key` (`server/apps/sync`), asi un reenvio nunca se aplica dos veces. Los pagos
  sin conexion solo agregan (`ifUnpaid`): si la cita ya tenia pago, el servidor responde 409
  y la app lo deja en "No se pudo guardar" para que la manicuri lo revise.
- **Globo en el icono** con las notificaciones sin leer (Badging API; tambien desde el push).
- **Compartir portafolio**: boton Compartir que entrega la foto en JPEG al menu del
  telefono (WhatsApp, Instagram...); en computadora descarga la foto y copia el texto.

### App de la clienta (marca del salon)

La pagina publica `/m/<slug>` se instala como la app de ese salon, no como Manicuba:

- `GET /m/<slug>/manifest.webmanifest`: nombre del salon, `start_url` a su pagina y su color.
- `GET /m/<slug>/icon/{192,512,180,maskable}`: icono con la inicial del salon sobre su paleta.
- La manicuri elige la paleta en Ajustes ("Color de tu app"; campo `Tenant.brand_theme`,
  paletas en `web/lib/brand.ts`). El panel de la manicuri conserva los colores de Manicuba.
- La pagina invita a la clienta a guardarla: boton de instalar en Android y pasos en iPhone.

### "Mis citas" de la clienta (sin contrasena)

- Pantalla `/m/<slug>/mis-citas` con sus proximas citas, solicitudes en curso, historial y puntos.
- `POST /api/public/me/` con `{clientKey?, requestTokens?}`. Con la llave personal
  (`Client.access_token`) devuelve todo su historial; sin ella, solo las solicitudes hechas
  desde ese telefono. Nunca devuelve notas privadas, alergias ni telefono.
- Una clienta nueva recibe su llave al agendar. Si el telefono ya existia en el salon, el
  formulario publico no entrega la llave ni modifica la ficha (cualquiera puede escribir un
  numero ajeno): la manicuri le envia su enlace personal desde la ficha de la clienta
  (`/m/<slug>/mis-citas#k=<llave>`), y puede renovarlo si se pierde el telefono
  (`POST /api/clients/<id>/reset-access/`).

### Detalles que enamoran a la clienta

Todo vive dentro de "Mis citas" y la portada del salon; la manicuri lo ajusta en Ajustes.

- **Fotos ligeras**: las fotos se reducen en el telefono antes de subirse (`lib/shrink-image.ts`):
  una foto de camara de varios MB sale en unos cientos de KB.
- **La clienta gestiona su cita** desde "Mis citas": confirma que va, la cambia a otra
  hora libre o la cancela, respetando el aviso minimo que fija el salon (12 h por defecto).
- **Preguntas frecuentes** del salon (Ajustes) visibles en su app.
- **Horas libres**: al pedir la cita la clienta elige dia y hora entre las que el salon
  tiene libres (`GET /api/public/tenants/<slug>/slots/?date=&serviceId=`), segun horario,
  bloqueos y citas ya puestas. Al aceptar la cotizacion nunca se inventa una hora: si no
  pidio ninguna o ya la ocuparon, elige otra alli mismo o acepta y la manicuri la agenda
  desde la solicitud ("Por agendar"). Un salon nuevo arranca con horario lunes a sabado 9-6.
- **Cotizaciones**: valen 7 dias si no se indica otra fecha y luego quedan vencidas; las
  que llevan mas de un dia sin respuesta salen en Clientas > "Para escribirles hoy".
- **Diario de unas**: en cada cita la manicuri sube la "Foto del resultado"
  (`POST /api/appointments/<id>/photo/`) y la clienta la ve en su diario.
- **Juega con ideas** (`/m/<slug>/ideas`): para la clienta que no sabe que hacerse. Elige
  colores, estilos, forma y largo (o "Sorprendeme") y ve combinaciones al azar (paletas
  armonicas, unas lisas con una o dos decoradas: flores, hojas, corazones...) dibujadas en
  su telefono, sin servidor. Puede guardar las que le gusten y con "Quiero algo asi" el
  dibujo viaja como foto de referencia, con su descripcion, a la solicitud de cotizacion.
  Son ilustraciones orientativas, no el diseno exacto.
- **Favoritos y "Quiero este"**: corazon en cada foto del portafolio (se guarda en el
  telefono) y un boton que abre el formulario con ese diseno ya elegido; la solicitud
  llega al panel con la foto (`inspirationId`).
- **Aviso de retoque**: pasados `retouchDays` (21 por defecto) desde su ultima visita la
  clienta ve el aviso, y la manicuri la encuentra en Clientas > "Para escribirles hoy"
  con el WhatsApp listo (`GET /api/clients/reminders/`).
- **Cumpleanos**: la clienta guarda dia y mes; en su semana ve el descuento
  (`birthdayDiscount`) y la manicuri ve el aviso en la cita y en "Para escribirles hoy".
- **Tarjeta de sellos + invita a una amiga**: enlace `/m/<slug>?ref=<codigo>`; cuando la
  amiga paga su primera cita, quien la invito gana `referralPoints` (una sola vez).
- **Lista de espera**: la clienta se apunta; al cancelarse una cita futura ve "Se libero
  un hueco" y la manicuri ve a quien ofrecerlo. La oferta desaparece si el hueco se ocupa.
- **Consejos de cuidado**: la manicuri los escribe en Ajustes (`/api/care-tips/`).

Los avisos aparecen dentro de la app y como atajos de WhatsApp para la manicuri; el
push automatico al telefono de la clienta queda para el paso siguiente (claves VAPID).

## Menos trabajo para la manicuri

- **Mi horario** (Agenda → Mi horario): horario semanal con pausas y dias cerrados. De ahi
  salen las horas que ven las clientas.
- **Cotizacion automatica** (opcional, Ajustes): un servicio con precio fijo y sin fotos se
  cotiza solo; la clienta acepta y elige su hora sin esperar. Lo que lleva fotos o diseno a
  medida sigue pasando por la manicuri, que ve el precio del servicio ya propuesto.
- **Salon nuevo con contenido**: horario, cinco servicios (sin precio), dos plantillas y
  tres consejos de ejemplo, todo editable.
- **Para escribirles hoy** (Clientas): por agendar, citas de manana sin confirmar,
  cotizaciones sin respuesta, retoques y cumpleanos, con el WhatsApp ya redactado.
- **Como va tu negocio** (Caja): ultimos 30 dias: que servicios dejan mas, cuantas
  solicitudes aceptan, cuantas no vinieron, dias mas llenos.
- **Cartel con QR** (Ajustes → Ver cartel) para imprimir o compartir.

## Suscripcion e "invita a otra manicuri"

- Cada salon nuevo empieza con **30 dias gratis** (`Tenant.paid_until`).
- Los pagos se anotan a mano (transferencia, efectivo): 
  `python manage.py record_payment <slug> [--months N]` suma 30 dias por mes.
- Cada manicuri tiene un enlace `…/registro?ref=<codigo>` (Ajustes > "Tu suscripcion").
  Cuando la invitada hace su **primer pago**, quien la invito gana 30 dias, una sola vez.
- `SUBSCRIPTION_PRICE_USD` (opcional, en `.env`) muestra el precio en el panel.
- Por ahora una suscripcion vencida **no bloquea** la app: solo se muestra como "Vencida".

## Sistema de notificaciones

Cobertura de eventos:

| Evento del dominio             | Destinatario  | Canales por defecto     |
|--------------------------------|---------------|-------------------------|
| Nueva solicitud publica        | Manicuri      | INAPP + Email + Push    |
| Mensaje de clienta             | Manicuri      | INAPP + Push            |
| Clienta acepta cotizacion      | Manicuri      | INAPP + Email + Push    |
| Clienta rechaza cotizacion     | Manicuri      | INAPP + Push            |
| Pago registrado                | Manicuri      | INAPP                   |
| Recordatorio 24h antes         | Manicuri      | INAPP + Push            |
| Cotizacion recibida            | Clienta       | Email + INAPP           |
| Cita confirmada / cancelada    | Clienta       | Email + INAPP           |
| Recordatorio 24h antes         | Clienta       | Email + INAPP           |

Infraestructura:

- **Dispatcher central** `apps.notifications.dispatcher.notify(...)` crea
  `NotificationEvent` + `NotificationDelivery` por canal, resolviendo
  `NotificationPreference` por usuario (con fallback a defaults).
- **Signals** en `apps/notifications/signals.py` traducen mutaciones del dominio
  (`ServiceRequest`, `Message`, `Quote`, `Appointment`) en notificaciones. No hace falta
  llamar manualmente al dispatcher desde las vistas.
- **Celery** envia email/SMS/push en background (`dispatch_delivery` con retry
  exponencial).
- **WebSocket** `/ws/notifications/?token=<jwt>` emite en vivo al bell del dashboard.
- **Web Push (VAPID)** via `pywebpush`: la manicuri pulsa "Activar" en el banner o en
  Ajustes → el navegador se suscribe → Django envia el payload JSON → el service worker
  muestra la notificacion tipo iOS/Android. Funciona en Safari 16.4+ sobre PWA instalada.
- **Preferencias por usuario** editables desde `/ajustes#notificaciones`: matriz de
  evento × canal + toggle global.

Para habilitar push en prod:

```bash
python -c "from py_vapid import Vapid; v=Vapid(); v.generate_keys(); \
  print(v.private_pem().decode()); print(v.public_pem().decode())"
# Guarda la privada en VAPID_PRIVATE_KEY (sin commit). La publica se expone via
# /api/notifications/push/public-key cuando el frontend se suscribe.
```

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

Necesita el Postgres del proyecto en marcha (crea su propia base `test_*`). Incluye:

- `test_booking_flow`: el recorrido de reservas contra la API real, con dos salones de
  prueba: horas libres, aceptar con y sin hora, dos clientas a la misma hora, cotizacion
  vencida y automatica, la clienta confirma/cambia/cancela su cita, aislamiento entre
  salones, y una prueba por cada correccion de la auditoria (ver `docs/AUDITORIA.md`).
- `test_phone` (telefonos cubanos), `test_subscription` (fechas de la suscripcion) y
  `test_notifications_defaults` (catalogo de avisos).

### Simulacion de un salon

`python scripts/simular.py` (desde `server/`, con el servidor en marcha) registra un salon
de prueba y hace pasar 40 clientas inventadas por todo el recorrido: solicitud, cotizacion,
aceptar eligiendo hora, cobro. Al final dice si alguna recibio un error o si se creo una
cita fuera de horario. Util para comprobar que un cambio no rompio el flujo principal.

## Capacidad y rendimiento

Para dimensionar tu VPS y saber cuantas manicuris + clientas concurrentes aguanta,
ver [`docs/CAPACITY.md`](docs/CAPACITY.md) — incluye tabla de sizing por tier,
puntos de saturacion esperados (Postgres metadata, workers, WS) y recomendaciones
de tuning.

Para medir **tu** maquina:
- `GET /api/health/detailed/` devuelve metricas en vivo (DB connections, Redis
  latency, Celery queue, loadavg, RSS).
- `loadtest/locustfile.py` simula carga realista (90 % clientas pidiendo
  cotizacion, 10 % manicuris en dashboard); ver `loadtest/README.md`.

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

- **La API no conecta a la base**: hay otro Postgres en 5432 y el de Docker esta en 5433.
  Revisa `server/.env` → `POSTGRES_PORT=5433`.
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
