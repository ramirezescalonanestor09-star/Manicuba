from rest_framework.routers import DefaultRouter

from .views import QuoteTemplateViewSet

router = DefaultRouter(trailing_slash=False)
router.register("", QuoteTemplateViewSet, basename="quote-template")

urlpatterns = router.urls
