from .base import *  # noqa: F403

DEBUG = True
ALLOWED_HOSTS = ["*"]
# En dev usamos lvh.me para subdominios *.lvh.me -> 127.0.0.1
INTERNAL_IPS = ["127.0.0.1"]
EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
