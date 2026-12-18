from rest_framework.routers import DefaultRouter

from .views import RequestViewSet

router = DefaultRouter(trailing_slash=False)
router.register("", RequestViewSet, basename="request")

urlpatterns = router.urls
