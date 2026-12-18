from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import CashReportView, ExpenseViewSet

router = DefaultRouter(trailing_slash=False)
router.register("expenses", ExpenseViewSet, basename="expense")

urlpatterns = [*router.urls, path("report", CashReportView.as_view())]
