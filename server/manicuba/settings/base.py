"""Settings base de Manicuba.

Reglas:
- `SHARED_APPS` contiene lo que vive en el schema `public` (tenants, usuarios, sesiones).
- `TENANT_APPS` contiene los modelos del negocio (clientas, solicitudes, citas…), cada uno
  aislado por schema de Postgres gracias a django-tenants.
- La ruta activa (URLConf) se elige en runtime segun el host: publico vs tenant.
"""
from __future__ import annotations

import os
from datetime import timedelta
from pathlib import Path

from corsheaders.defaults import default_headers
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent
load_dotenv(BASE_DIR / ".env")


def env(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, default)
    if value is None:
        raise RuntimeError(f"Falta la variable de entorno {name}")
    return value


def env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    raw = os.environ.get(name, default)
    return [x.strip() for x in raw.split(",") if x.strip()]


SECRET_KEY = env("DJANGO_SECRET_KEY", "dev-insecure-change-me")
DEBUG = env_bool("DJANGO_DEBUG", False)
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,.lvh.me")

# ---------------------------------------------------------------------------
# Aplicaciones
# ---------------------------------------------------------------------------
SHARED_APPS = [
    "django_tenants",               # debe ir primero para el multi-schema
    "apps.tenants",                 # TenantModel + Domain

    "django.contrib.contenttypes",
    "django.contrib.auth",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",

    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "drf_spectacular",
    "storages",
    "django_celery_beat",

    "apps.users",                   # Custom User con FK a Tenant
    "apps.common",                  # modelos globales de auditoria
]

TENANT_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",

    "apps.clients",
    "apps.services",
    "apps.quote_templates",
    "apps.requests",
    "apps.appointments",
    "apps.availability",
    "apps.messaging",
    "apps.gallery",
    "apps.cash",
    "apps.notifications",
    "apps.sync",
    "apps.engagement",
]

# Sin cola de tareas (TASKS_SYNC=1) no hace falta celery-beat ni sus dependencias.
if env_bool("TASKS_SYNC", False):
    SHARED_APPS.remove("django_celery_beat")

INSTALLED_APPS = list({*SHARED_APPS, *TENANT_APPS})

TENANT_MODEL = "tenants.Tenant"
TENANT_DOMAIN_MODEL = "tenants.Domain"
PUBLIC_SCHEMA_URLCONF = "manicuba.urls_public"
ROOT_URLCONF = "manicuba.urls_tenant"

AUTH_USER_MODEL = "users.User"

# ---------------------------------------------------------------------------
# Middleware
# ---------------------------------------------------------------------------
MIDDLEWARE = [
    "apps.tenants.middleware.SalonMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "apps.sync.middleware.IdempotencyMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

# ---------------------------------------------------------------------------
# Base de datos (postgres tenant-aware)
# ---------------------------------------------------------------------------
DATABASES = {
    "default": {
        "ENGINE": "django_tenants.postgresql_backend",
        "NAME": env("POSTGRES_DB", "manicuba"),
        "USER": env("POSTGRES_USER", "manicuba"),
        "PASSWORD": env("POSTGRES_PASSWORD", "manicuba"),
        "HOST": env("POSTGRES_HOST", "localhost"),
        "PORT": env("POSTGRES_PORT", "5433"),
    }
}
DATABASE_ROUTERS = ("django_tenants.routers.TenantSyncRouter",)

# ---------------------------------------------------------------------------
# Password hashing (argon2 preferido, igual que en la version Node)
# ---------------------------------------------------------------------------
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

# ---------------------------------------------------------------------------
# DRF + JWT
# ---------------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",),
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_THROTTLE_CLASSES": (
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
        "rest_framework.throttling.ScopedRateThrottle",
    ),
    "DEFAULT_THROTTLE_RATES": {
        "anon": "120/min",
        "user": "600/min",
        "public_write": "10/min",
        "public_read": "60/min",
    },
    "EXCEPTION_HANDLER": "apps.common.exceptions.manicuba_exception_handler",
    # El frontend consume listas planas y numeros (no strings) para los importes.
    "COERCE_DECIMAL_TO_STRING": False,
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=30),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "sub",
    "TOKEN_OBTAIN_SERIALIZER": "apps.users.serializers.ManicubaTokenObtainPairSerializer",
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Manicuba API",
    "DESCRIPTION": "API multi-tenant para manicuris cubanas.",
    "VERSION": "0.2.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = (*default_headers, "idempotency-key", "x-salon")
CORS_EXPOSE_HEADERS = ("Idempotent-Replay",)
CORS_ALLOWED_ORIGIN_REGEXES = [
    r"^https?://([a-z0-9-]+\.)?localhost(:\d+)?$",
    r"^https?://([a-z0-9-]+\.)?lvh\.me(:\d+)?$",
    r"^https?://([a-z0-9-]+\.)?manicuba\.app$",
]
# Origenes extra de la web (p. ej. https://manicuba-brasender.alwaysdata.net).
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "")

# ---------------------------------------------------------------------------
# Celery
# ---------------------------------------------------------------------------
# Hosting sin Redis ni procesos en segundo plano (alwaysdata): TASKS_SYNC=1 hace que los
# envios salgan dentro de la peticion; los recordatorios los manda el cron con
# `manage.py send_due_reminders`.
TASKS_SYNC = env_bool("TASKS_SYNC", False)
CELERY_TASK_ALWAYS_EAGER = TASKS_SYNC
CELERY_TASK_EAGER_PROPAGATES = False
CELERY_BROKER_URL = env("REDIS_URL", "redis://localhost:6380/0")
CELERY_RESULT_BACKEND = env("REDIS_URL", "redis://localhost:6380/0")
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TIMEZONE = env("TIME_ZONE", "America/Havana")
if not TASKS_SYNC:
    CELERY_BEAT_SCHEDULER = "django_celery_beat.schedulers:DatabaseScheduler"

# ---------------------------------------------------------------------------
# Channels
# ---------------------------------------------------------------------------
ASGI_APPLICATION = "manicuba.asgi.application"
CHANNEL_LAYERS = {
    "default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}
    if TASKS_SYNC
    else {
        "BACKEND": "channels_redis.core.RedisChannelLayer",
        "CONFIG": {"hosts": [env("REDIS_URL", "redis://localhost:6380/0")]},
    }
}

# ---------------------------------------------------------------------------
# Archivos / media
# ---------------------------------------------------------------------------
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"
# Sin nginx delante (alwaysdata): Django sirve los archivos subidos.
SERVE_MEDIA = env_bool("SERVE_MEDIA", False)
# Dominio bajo el que se crea el subdominio de cada salon nuevo (vacio = el del host).
TENANT_BASE_DOMAIN = env("TENANT_BASE_DOMAIN", "")

STORAGES_DRIVER = env("STORAGE_DRIVER", "local")
if STORAGES_DRIVER == "s3":
    STORAGES = {
        "default": {
            "BACKEND": "storages.backends.s3.S3Storage",
            "OPTIONS": {
                "bucket_name": env("S3_BUCKET"),
                "region_name": env("S3_REGION", "auto"),
                "endpoint_url": os.environ.get("S3_ENDPOINT") or None,
                "access_key": env("S3_ACCESS_KEY"),
                "secret_key": env("S3_SECRET_KEY"),
                "default_acl": None,
                "querystring_auth": False,
                "custom_domain": os.environ.get("S3_PUBLIC_BASE_URL") or None,
            },
        },
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    }
else:
    STORAGES = {
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    }

# ---------------------------------------------------------------------------
# Templates (necesarios para contrib.admin aunque no lo expongamos siempre)
# ---------------------------------------------------------------------------
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    }
]

# ---------------------------------------------------------------------------
# Localizacion
# ---------------------------------------------------------------------------
LANGUAGE_CODE = "es-cu"
TIME_ZONE = env("TIME_ZONE", "America/Havana")
USE_I18N = True
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ---------------------------------------------------------------------------
# Negocio (defaults)
# ---------------------------------------------------------------------------
WEB_PUBLIC_URL = env("WEB_PUBLIC_URL", "http://lvh.me:3000")
REMINDER_LEAD_MINUTES = int(env("REMINDER_LEAD_MINUTES", "1440"))

# SMTP
EMAIL_BACKEND = env("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
EMAIL_HOST = os.environ.get("SMTP_HOST", "")
EMAIL_PORT = int(os.environ.get("SMTP_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("SMTP_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("SMTP_PASS", "")
EMAIL_USE_TLS = env_bool("SMTP_USE_TLS", True)
DEFAULT_FROM_EMAIL = env("SMTP_FROM", "Manicuba <no-reply@manicuba.app>")

# SMS (adapter pluggable; "noop" por defecto)
SMS_DRIVER = env("SMS_DRIVER", "noop")
SMS_CUBACEL_API_URL = os.environ.get("SMS_CUBACEL_API_URL", "")
SMS_CUBACEL_API_KEY = os.environ.get("SMS_CUBACEL_API_KEY", "")

# Web Push (VAPID). Generar: py_vapid -> private_pem / public_pem.
# La publica se expone a /api/notifications/push/public-key.
VAPID_PRIVATE_KEY = os.environ.get("VAPID_PRIVATE_KEY", "")
VAPID_PUBLIC_KEY = os.environ.get("VAPID_PUBLIC_KEY", "")
VAPID_CLAIM_EMAIL = os.environ.get("VAPID_CLAIM_EMAIL", "support@manicuba.app")

# Precio mensual de la suscripcion en USD (solo informativo en el panel; vacio = no se muestra).
SUBSCRIPTION_PRICE_USD = env("SUBSCRIPTION_PRICE_USD", "") or None
