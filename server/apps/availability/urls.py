from rest_framework.routers import DefaultRouter

from .views import ExceptionViewSet, WindowViewSet

router = DefaultRouter(trailing_slash=False)
router.register("windows", WindowViewSet, basename="availability-window")
router.register("exceptions", ExceptionViewSet, basename="availability-exception")

urlpatterns = router.urls
