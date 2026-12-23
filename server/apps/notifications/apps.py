from django.apps import AppConfig


class NotificationsConfig(AppConfig):
    name = "apps.notifications"
    label = "notifications"

    def ready(self) -> None:
        # Conecta los receivers de signals del dominio.
        from . import signals  # noqa: F401
