"""Settings de produccion.

Diferencias con dev:
- DEBUG apagado, SECRET_KEY obligatoria desde env.
- SECURE_* y CSRF cookies estrictas.
- SMTP real via variables SMTP_*.
"""
from .base import *  # noqa: F403
from .base import env, env_bool, env_list

DEBUG = False
SECRET_KEY = env("DJANGO_SECRET_KEY")  # debe venir del entorno
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "manicuba.app,.manicuba.app")

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = env_bool("DJANGO_SSL_REDIRECT", True)
SECURE_HSTS_SECONDS = int(env("DJANGO_HSTS_SECONDS", "31536000"))
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True

EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"

# Limites de peticiones: detras de nginx (un proxy) y con contadores compartidos en Redis.
REST_FRAMEWORK["NUM_PROXIES"] = int(env("NUM_PROXIES", "1"))  # noqa: F405
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": env("CACHE_URL", env("REDIS_URL", "redis://localhost:6379/0")),
    }
}
