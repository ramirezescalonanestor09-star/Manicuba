from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import NotificationViewSet, PreferencesView, PushPublicKeyView, PushSubscriptionView

router = DefaultRouter()
router.register("", NotificationViewSet, basename="notification")

# Las rutas literales van antes del router: si no, "preferences/" cae en el detalle (<pk>/).
urlpatterns = [
    path("preferences/", PreferencesView.as_view()),
    path("push/public-key/", PushPublicKeyView.as_view()),
    path("push/subscribe/", PushSubscriptionView.as_view()),
    *router.urls,
]
