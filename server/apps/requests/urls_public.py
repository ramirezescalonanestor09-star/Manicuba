from django.urls import path

from apps.messaging.views import PublicThreadMessagesView

from .views import (
    PublicAppointmentActionView,
    PublicBirthdayView,
    PublicDecisionView,
    PublicMeView,
    PublicRequestCreateView,
    PublicRequestView,
    PublicSlotsView,
    PublicTenantView,
    PublicWaitlistView,
)

urlpatterns = [
    path("me/", PublicMeView.as_view()),
    path("me/birthday/", PublicBirthdayView.as_view()),
    path("me/waitlist/", PublicWaitlistView.as_view()),
    path("me/appointments/<int:pk>/<str:action>/", PublicAppointmentActionView.as_view()),
    path("tenants/<slug:slug>/", PublicTenantView.as_view()),
    path("tenants/<slug:slug>/requests/", PublicRequestCreateView.as_view()),
    path("tenants/<slug:slug>/slots/", PublicSlotsView.as_view()),
    path("requests/<str:token>/", PublicRequestView.as_view()),
    path("requests/<str:token>/decision/", PublicDecisionView.as_view()),
    path("threads/<str:token>/messages/", PublicThreadMessagesView.as_view()),
]
