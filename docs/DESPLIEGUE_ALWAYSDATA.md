# Despliegue en alwaysdata (hosting compartido)

Para ir probando Manicuba en la misma cuenta de alwaysdata donde ya corre Casebufete, sin
Docker, sin Redis y sin procesos en segundo plano. Sigue el mismo patron que esa app: venv
propio, sitios del panel, PostgreSQL de alwaysdata y cron del panel.

En esta guia: `CUENTA` es el nombre de la cuenta (p. ej. `brasender`) y `HOST` la direccion
que tendra Manicuba (p. ej. `manicuba.brasender.alwaysdata.net`).

## Como queda montado

Manicuba son **dos sitios** que comparten **una sola direccion**:

| Sitio | Tipo en el panel | Direcciones |
| --- | --- | --- |
| Web (Next.js) | Node.js | `HOST` |
| API (Django) | Python WSGI | `HOST/api` y `HOST/media` |

Al compartir direccion no hay problemas de CORS y todos los salones viven bajo `HOST`
(`HOST/m/<salon>`), sin necesitar un subdominio por salon.

**Lo primero que hay que comprobar: la direccion.** `CUENTA.alwaysdata.net` ya la usa
Casebufete y una direccion pertenece a un solo sitio. Manicuba necesita otra:

1. Probar en el panel `manicuba.CUENTA.alwaysdata.net`. No pude confirmar en la documentacion
   de alwaysdata que el plan gratuito acepte subdominios de la direccion de la cuenta.
2. Si el panel la rechaza: crear una segunda cuenta gratuita (p. ej. `manicuba`, que da
   `manicuba.alwaysdata.net`) o usar un dominio propio en un plan de pago.

## 1. En el panel (una sola vez)

1. **Base de datos** · Databases → PostgreSQL → Add database. Anotar base, usuario y
   contrasena. El usuario debe tener todos los permisos sobre la base: Manicuba crea un
   *schema* de Postgres por cada salon. Si el registro de un salon falla con
   «permission denied for database», revisar los permisos de ese usuario en el panel.
2. **Sitio API** · Web → Sites → Add site, tipo **Python WSGI**:
   - Addresses: `HOST/api` y `HOST/media` (dejar **sin marcar** la opcion de recortar la ruta)
   - Application path: `www/manicuba/server/manicuba/wsgi.py`
   - Working directory: `www/manicuba/server`
   - Python version: 3.12 o superior, la misma del venv · Virtualenv directory: `venv-manicuba`
   - Environment variables: `DJANGO_SETTINGS_MODULE=manicuba.settings.prod`
3. **Sitio Web** · Add site, tipo **Node.js** (version 20 o 22):
   - Addresses: `HOST`
   - Command: `node_modules/.bin/next start -H $IP -p $PORT`
   - Working directory: `www/manicuba/web`

Las rutas son relativas a `/home/CUENTA/`, igual que en Casebufete.

## 2. Primera instalacion (por SSH)

```bash
ssh CUENTA@ssh-CUENTA.alwaysdata.net
cd ~/www
git clone https://github.com/ramirezescalonanestor09-star/Manicuba.git manicuba
cd manicuba
python3 --version                      # 3.12 o superior
python3 -m venv ~/venv-manicuba

cp deploy/alwaysdata/env.server.example server/.env   # y rellenarlo
cp deploy/alwaysdata/env.web.example web/.env         # y poner HOST

bash deploy/alwaysdata/deploy.sh       # BRANCH=<rama> delante si no es main
```

Despues, **Restart** de los dos sitios en el panel y abrir `https://HOST/registro` para crear
el primer salon. Para cargar el salon de ejemplo: `python manage.py seed_demo` (dentro de
`server/`, con el venv activo y `DJANGO_SETTINGS_MODULE=manicuba.settings.prod`).

## 3. Cada despliegue

```bash
ssh CUENTA@ssh-CUENTA.alwaysdata.net 'bash ~/www/manicuba/deploy/alwaysdata/deploy.sh'
```

Actualiza el codigo, instala dependencias, **migra siempre** (schema compartido y el de cada
salon) y compila la web. Luego Restart de los dos sitios. Con `SKIP_WEB=1` delante se salta el
build cuando solo cambio el servidor.

## 4. Cron del panel

Ver `deploy/alwaysdata/cron.txt`: una tarea **cada hora** con `send_due_reminders`
(recordatorios de citas) y un respaldo diario con `pg_dump`.

## 5. Que cambia respecto al VPS

| Tema | VPS | alwaysdata |
| --- | --- | --- |
| Salon de cada peticion | subdominio (`salon.manicuba.app`) | una direccion: se deduce del enlace, del token publico o de la sesion |
| Envios (correo, push) | Celery + Redis | `TASKS_SYNC=1`: salen dentro de la peticion |
| Recordatorios | Celery con hora programada | cron cada hora (`send_due_reminders`) |
| Chat en vivo | WebSocket (daphne) | sin WebSocket: el chat se refresca solo cada 8 s |
| Fotos subidas | nginx | `SERVE_MEDIA=1`: las sirve Django |
| Reinicio | systemd | boton Restart del panel |

## 6. Limites a tener en cuenta

- **Memoria para compilar la web.** El plan gratuito tiene 256 MB de RAM y `next build` suele
  pedir mas. Si el build muere («Killed» o «JavaScript heap out of memory»), compilar en otra
  maquina con el mismo `web/.env` y subir la carpeta:
  `rsync -a web/.next/ CUENTA@ssh-CUENTA.alwaysdata.net:www/manicuba/web/.next/`
  y desplegar con `SKIP_WEB=1`.
- **Arranque en frio.** alwaysdata detiene los sitios tras 30 minutos sin visitas; la primera
  visita despues tarda unos segundos.
- **Push.** Sin claves VAPID en `server/.env` no hay avisos push (el resto funciona).
- Los enlaces `/r/<token>` creados antes de este modo (sin el prefijo `s<id>.`) solo abren
  con subdominio por salon; en una instalacion nueva no hay ninguno.

## 7. Comprobaciones tras desplegar

- `https://HOST/api/health/` responde `200`.
- `https://HOST/registro` crea un salon y entra al panel.
- `https://HOST/m/<salon>` muestra la portada con sus fotos; pedir una cotizacion abre
  `https://HOST/r/s<id>.<token>`.
- En el panel, la solicitud aparece en «Solicitudes» y solo en ese salon.
- `python manage.py send_due_reminders` a mano imprime «Recordatorios enviados: N».

## 8. Si algo no responde

Los registros estan en `~/admin/logs/` (`http`, `uwsgi`, `sites`), como en Casebufete.

| Sintoma | Causa habitual |
| --- | --- |
| 502 en `/api/…` y uWSGI dice `No module named 'django'` | la version de Python del sitio no es la del venv |
| Bad Request (400) en `/api/…` | `HOST` no esta en `DJANGO_ALLOWED_HOSTS` |
| La web carga pero todo dice «Sin conexion» | `web/.env` tenia otra direccion al compilar: corregir y volver a compilar |
| Las fotos no se ven | falta la direccion `HOST/media` en el sitio API o `SERVE_MEDIA=1` |
| 404 en `/api/…` con la ruta duplicada o cortada | la opcion de recortar la ruta esta marcada en el sitio API |
| Bucle de redireccion | `DJANGO_SSL_REDIRECT=0` en `server/.env` |
