# Capacidad y rendimiento

Guia para dimensionar el VPS que corre Manicuba. Los numeros estan calculados con
la stack actual (Django 5 + DRF + Daphne + Celery + Postgres + Redis + Nginx) sobre
un VPS Linux generico, con `gunicorn` sync + `daphne` para WebSocket.

## TL;DR

| Perfil        | Manicuris registradas | Clientas concurrentes | VPS sugerido       |
|---------------|-----------------------|-----------------------|--------------------|
| MVP           | Hasta 20              | 20-50                 | 1 vCPU · 1 GB RAM  |
| Crecimiento   | Hasta 200             | 100-300               | 2 vCPU · 4 GB RAM  |
| Consolidado   | Hasta 1 000           | 300-800               | 4 vCPU · 8 GB RAM  |
| Escala        | > 1 000               | > 800                 | Multi-nodo + pgbouncer + Redis cluster |

"Clientas concurrentes" = clientas con la PWA abierta (WebSocket activo) en ese
instante. No es el total de clientas registradas: cada manicuri suele tener 50-200
clientas en BD y solo 1-3 abriendo la app a la vez.

## Por donde empieza a doler

En orden tipico de saturacion con la stack actual:

1. **Postgres: numero de esquemas** (django-tenants). Cada manicuri = 1 schema con
   ~12 tablas. 100 manicuris -> 1 200 tablas en el catalogo. A 500 manicuris la
   metadata del planner empieza a pesar (introspeccion mas lenta, autovacuum mas
   trabajoso). Umbral practico: **~500 schemas por instancia**. Mas alla: usar
   `connection pooling` tipo pgbouncer en modo `transaction` + considerar sharding
   por tenant.
2. **Daphne / WebSocket**: cada conexion consume ~50 KB RAM. 1 GB RAM = ~15 000 WS
   teoricas, pero en la practica limitado por descriptores de archivo (`ulimit -n`)
   y por el worker pool. Umbral razonable: **1 000-2 000 WS por proceso daphne**.
3. **Gunicorn sync**: cada worker atiende 1 request a la vez. Formula clasica:
   `workers = (2 × vCPU) + 1`. Con workers=3 y p95 de 150 ms, aguanta ~20 req/s
   antes de hacer cola. Para el pico de fotos (upload + Pillow) es I/O + CPU: el
   procesamiento real toma 100-400 ms por foto.
4. **Celery**: con 2 workers x concurrencia 2 = 4 tareas simultaneas. Recordatorios
   + envio de email/SMS/push son < 200 ms, asi que soporta ~1 000 jobs/min
   tranquilo. Si creces mucho, separar cola `notifications` de cola `images`.
5. **Redis**: casi gratis (< 20 MB de memoria para 1 000 WS y la cola de Celery).

## Estimacion de carga por manicuri activa

Basado en el perfil tipo (una manicuri con 100 clientas registradas, 5-15 citas
por dia):

| Metrica                       | Valor tipico     |
|-------------------------------|------------------|
| Solicitudes publicas / dia    | 2 - 8            |
| Mensajes de chat / dia        | 20 - 100         |
| WS concurrentes (pico)        | 1 operadora + 2 clientas |
| Peticiones DRF / dia          | 500 - 1 500      |
| Peticiones DRF (pico/hora)    | 80 - 200         |
| Fotos subidas (10-500 KB) / dia | 10 - 40        |
| Storage por manicuri / año    | 1 - 3 GB         |

Para 100 manicuris activas simultaneamente:
- Picos de **~500 req/min DRF** (manejable con gunicorn workers=3).
- **~300 WS concurrentes** (sobra con un daphne).
- Celery procesa **~20 reminders + 100 emails / dia** sin suda.

## VPS sugeridos (medidos aproximando, no benchmarks finos)

### VPS 1: 1 vCPU · 1 GB RAM · 25 GB SSD (~$5/mes)

- Stack: `gunicorn workers=2`, `daphne 1`, `celery concurrency=1`, Postgres 16,
  Redis 7, nginx. Todo en el mismo nodo.
- Capacidad:
  - 20 manicuris registradas.
  - 10 - 15 req/s DRF antes de latencia visible.
  - 100 WS concurrentes.
- Riesgos: swap si subes muchas fotos a la vez; Pillow es lo mas RAM-intensivo.
- Ideal para probar con tus primeras manicuris.

### VPS 2: 2 vCPU · 4 GB RAM · 80 GB SSD (~$20/mes)

- Stack: `gunicorn workers=3`, `daphne 1`, `celery concurrency=2`, Postgres (con
  shared_buffers=1GB), Redis, nginx.
- Capacidad:
  - 200 manicuris.
  - 30 - 50 req/s DRF.
  - 500 WS concurrentes.
  - Procesa ~5 fotos simultaneas sin saturar.
- Punto donde conviene activar logs rotativos y vacuum nocturno.

### VPS 3: 4 vCPU · 8 GB RAM · 160 GB SSD (~$40-50/mes)

- Stack: `gunicorn workers=5`, `daphne 2` detras de nginx (upstream round-robin),
  `celery concurrency=3`, Postgres (shared_buffers=2GB, work_mem=16MB), Redis.
- Capacidad:
  - 1 000 manicuris.
  - 80 - 150 req/s DRF.
  - 1 500 WS concurrentes.
- A partir de aqui conviene **separar Postgres y Redis** a sus propios nodos.

### Escala > 1 000 manicuris

- **Postgres**: pgbouncer (modo transaction, pool=25 por worker) + instancia
  dedicada 4-8 vCPU / 16 GB. Considera read replicas para reportes de caja.
- **App servers**: 2-4 nodos de 4 vCPU detras de nginx balanceador; sticky sessions
  no son necesarias porque los JWT son stateless.
- **Daphne**: 2 instancias por app server. Redis como channel layer compartido ya
  esta configurado (`channels-redis`).
- **Celery**: nodos dedicados; separar en colas `notifications` (push/sms/email) y
  `images` (procesar fotos grandes).
- **Media**: migrar de `FileSystemStorage` local a S3/R2. El codigo ya soporta
  `STORAGE_DRIVER=s3` sin cambios.
- **CDN**: delante de `/media/*` y `/_next/static/*` baja el ancho de banda de tu
  servidor al 5-10 %.

## Como medirlo en tu caso

### 1. Metricas en vivo

```bash
curl http://localhost:8000/api/health/detailed/ | python -m json.tool
```

Devuelve:
- `db.connections_active` / `connections_max` (alerta > 80 %).
- `db.latency_ms` (alerta > 20 ms).
- `redis.latency_ms` (alerta > 5 ms).
- `celery.active_tasks` y `reserved_tasks` (alerta si creciendo).
- `process.rss_kb` y `loadavg_5m`.

### 2. Carga sintetica con Locust

Ver `loadtest/README.md`. Script simula 90 % clientas pidiendo cotizacion y
10 % manicuris trabajando el dashboard. Lo normal es correrlo contra un VPS
ya montado:

```bash
locust -f loadtest/locustfile.py --host https://salon-demo.manicuba.app \
       --users 100 --spawn-rate 5 --run-time 5m --headless
```

Buscar en la salida: `p95 < 500 ms` y `0 % failure rate` indica que el perfil
soporta esa carga.

### 3. Proyeccion rapida

- Manicuris registradas _activas_ en la semana: `N`.
- Picos diarios: 10 - 20 % de `N` conectadas a la vez.
- Como clientas concurrentes: multiplicar por 1.5 - 3.
- Si WS activos > 1 000: añade segundo daphne.
- Si DB connections > 80 %: pgbouncer o reduce workers.

## Tuning recomendado por capa

### Nginx

```nginx
worker_connections 2048;
keepalive_timeout 65;
client_max_body_size 50M;
# Compresion para JSON de DRF:
gzip on;
gzip_types application/json text/plain;
```

### Gunicorn (prod)

```ini
# /etc/systemd/system/gunicorn.service ya esta en deploy/
# Ajustar segun tamano:
--workers = (2 * vCPU) + 1
--worker-class = sync  # cambiar a gthread + --threads 4 si es I/O-bound
--timeout = 30
--max-requests = 1000  # recicla workers (evita memory leaks acumulados)
--max-requests-jitter = 100
```

### Postgres (16)

Para 4 GB RAM dedicada a Postgres:

```conf
shared_buffers = 1GB
effective_cache_size = 3GB
work_mem = 16MB
maintenance_work_mem = 256MB
max_connections = 100
```

Con pgbouncer encima:

```ini
pool_mode = transaction
default_pool_size = 20
max_client_conn = 500
```

### Celery

```python
# settings:
CELERY_WORKER_PREFETCH_MULTIPLIER = 1      # evita acaparar
CELERY_TASK_ACKS_LATE = True                # ya activado en dispatch_delivery
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True
```

Lanzar workers separados por cola cuando crezcas:

```bash
celery -A manicuba worker -Q notifications -c 4 -n notif@%h
celery -A manicuba worker -Q images -c 2 -n images@%h
```

## Qué romperá primero (apuesto por esto)

Si pasas de 500 manicuris sin tunear nada:

1. **Latencia de DRF subira a 1-2 s** porque Postgres hace un seq scan del catalogo
   en cada request (cada tenant es un schema -> `SET search_path` por peticion ->
   el planner debe reinvalidar cachés).
2. **Workers de gunicorn se saturan** y nginx empieza a devolver `502 Bad Gateway`
   cuando el upstream no responde en 30 s.
3. **Celery cola crece** y los recordatorios llegan tarde (notorio con `watch` en
   `/api/health/detailed/`).

Senales tempranas (chequea semanalmente al principio):
- `/api/health/detailed` con `connections_pct > 70 %`.
- `loadavg_5m > vCPU`.
- `celery.reserved_tasks` > 50 sostenidos.

## Backup y recuperacion (fuera de scope pero relacionado)

- Postgres: `pg_dump` nocturno + retener 7 dias; con > 500 manicuris, replica streaming.
- Media: si `STORAGE_DRIVER=local`, rsync a storage externo; si s3, versioning
  activado en el bucket.
- Redis: Celery pierde solo tareas pendientes al reiniciar (son idempotentes con
  autoretry); no critico.
