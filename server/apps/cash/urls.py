from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import CashReportView, ExpenseViewSet, InsightsView

router = DefaultRouter()
router.register("expenses", ExpenseViewSet, basename="expense")

urlpatterns = [*router.urls, path("report/", CashReportView.as_view()),
    path("insights/", InsightsView.as_view()),
]
