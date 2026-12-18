from rest_framework.routers import DefaultRouter

from .views import GalleryViewSet

router = DefaultRouter(trailing_slash=False)
router.register("", GalleryViewSet, basename="gallery")

urlpatterns = router.urls
