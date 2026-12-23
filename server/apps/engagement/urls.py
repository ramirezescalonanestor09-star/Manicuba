from rest_framework.routers import DefaultRouter

from .views import CareTipViewSet, WaitlistViewSet

router = DefaultRouter()
router.register("care-tips", CareTipViewSet, basename="care-tip")
router.register("waitlist", WaitlistViewSet, basename="waitlist")
urlpatterns = router.urls
