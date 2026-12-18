from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import NotificationViewSet, PreferencesView, PushPublicKeyView, PushSubscriptionView

router = DefaultRouter(trailing_slash=False)
router.register("", NotificationViewSet, basename="notification")

urlpatterns = [
    *router.urls,
    path("preferences", PreferencesView.as_view()),
    path("push/public-key", PushPublicKeyView.as_view()),
    path("push/subscribe", PushSubscriptionView.as_view()),
]
