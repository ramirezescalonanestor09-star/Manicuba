from django.urls import path

from .views import AvailableNowView, BackupView, TenantView

urlpatterns = [
    path("", TenantView.as_view()),
    path("available-now/", AvailableNowView.as_view()),
    path("backup/", BackupView.as_view()),
]
