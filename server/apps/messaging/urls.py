from rest_framework.routers import DefaultRouter

from .views import ThreadViewSet

router = DefaultRouter(trailing_slash=False)
router.register("", ThreadViewSet, basename="thread")

urlpatterns = router.urls
