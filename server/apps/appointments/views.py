from __future__ import annotations

from django.db import connection
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.availability.services import assert_slot_free
from apps.common.audit import log_action
from apps.common.permissions import IsTenantUser

from .models import Appointment, AppointmentStatus
from .serializers import AppointmentSerializer, PaymentSerializer


class AppointmentViewSet(viewsets.ModelViewSet):
    serializer_class = AppointmentSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = Appointment.objects.select_related("client", "service").all()

    def get_queryset(self):
        qs = super().get_queryset()
        frm = self.request.query_params.get("from")
        to = self.request.query_params.get("to")
        if frm:
            qs = qs.filter(start_at__gte=frm)
        if to:
            qs = qs.filter(start_at__lte=to)
        return qs

    def perform_create(self, serializer):
        start = serializer.validated_data["start_at"]
        end = serializer.validated_data["end_at"]
        assert_slot_free(start, end)
        appt = serializer.save()
        # Programar recordatorio en Celery.
        from apps.notifications.tasks import schedule_appointment_reminder
        job = schedule_appointment_reminder(appt.id, start)
        if job:
            Appointment.objects.filter(pk=appt.pk).update(reminder_job_id=job)
        log_action(
            tenant=connection.tenant, user=self.request.user,
            action="CREATE", entity="Appointment", entity_id=appt.id,
        )

    def perform_update(self, serializer):
        instance: Appointment = self.get_object()
        start = serializer.validated_data.get("start_at", instance.start_at)
        end = serializer.validated_data.get("end_at", instance.end_at)
        if start != instance.start_at or end != instance.end_at:
            assert_slot_free(start, end, ignore_appointment_id=instance.id)
        appt = serializer.save()
        log_action(
            tenant=connection.tenant, user=self.request.user,
            action="UPDATE", entity="Appointment", entity_id=appt.id,
            metadata={"changes": list(serializer.validated_data.keys())},
        )

    @action(detail=True, methods=["patch"], url_path="status")
    def set_status(self, request, pk=None):
        """Confirmar, cancelar o marcar que no vino. Completar se hace al cobrar."""
        appt = self.get_object()
        new = request.data.get("status")
        allowed = {
            AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED,
            AppointmentStatus.CANCELLED, AppointmentStatus.NO_SHOW,
        }
        if new not in allowed:
            return Response(
                {"detail": "Estado no valido", "code": "invalid_status"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if appt.paid_at:
            return Response(
                {"detail": "La cita ya esta cobrada; no se puede cambiar su estado",
                 "code": "already_paid"},
                status=status.HTTP_409_CONFLICT,
            )
        appt.status = new
        appt.save()
        log_action(
            tenant=connection.tenant, user=request.user,
            action="STATUS", entity="Appointment", entity_id=appt.id,
            metadata={"status": new},
        )
        return Response(AppointmentSerializer(appt).data)

    @action(detail=True, methods=["patch"])
    def payment(self, request, pk=None):
        appt = self.get_object()
        s = PaymentSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        if s.validated_data.get("ifUnpaid") and appt.paid_at:
            return Response(
                {"detail": "Esta cita ya tenia un pago registrado", "code": "already_paid"},
                status=status.HTTP_409_CONFLICT,
            )
        already_paid = appt.paid_at is not None
        appt.amount_paid = s.validated_data["amountPaid"]
        appt.tip_amount = s.validated_data.get("tipAmount") or 0
        appt.currency = s.validated_data["currency"]
        appt.payment_method = s.validated_data["paymentMethod"]
        appt.paid_at = s.validated_data.get("paidAt") or timezone.now()
        appt.status = AppointmentStatus.COMPLETED
        appt.save()
        # Incrementa loyalty points.
        if not already_paid:
            appt.client.loyalty_points = (appt.client.loyalty_points or 0) + 1
            appt.client.save(update_fields=["loyalty_points"])
        log_action(
            tenant=connection.tenant, user=request.user,
            action="PAY", entity="Appointment", entity_id=appt.id,
            metadata={"amount": str(appt.amount_paid), "currency": appt.currency},
        )
        return Response(AppointmentSerializer(appt).data, status=status.HTTP_200_OK)
