from rest_framework.routers import DefaultRouter

from .views import QuoteTemplateViewSet

router = DefaultRouter()
router.register("", QuoteTemplateViewSet, basename="quote-template")

urlpatterns = router.urls
