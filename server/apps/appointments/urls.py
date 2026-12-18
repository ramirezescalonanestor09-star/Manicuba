from rest_framework.routers import DefaultRouter

from .views import AppointmentViewSet

router = DefaultRouter(trailing_slash=False)
router.register("", AppointmentViewSet, basename="appointment")

urlpatterns = router.urls
