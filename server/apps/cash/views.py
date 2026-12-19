from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from django.utils import timezone
from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.appointments.models import Appointment, AppointmentStatus
from apps.common.permissions import IsTenantUser

from .models import Expense
from .serializers import ExpenseSerializer


class ExpenseViewSet(viewsets.ModelViewSet):
    serializer_class = ExpenseSerializer
    permission_classes = [IsAuthenticated, IsTenantUser]
    queryset = Expense.objects.all()

    def perform_create(self, serializer):
        if "date" not in serializer.validated_data:
            serializer.save(date=timezone.now())
        else:
            serializer.save()


class CashReportView(APIView):
    permission_classes = [IsAuthenticated, IsTenantUser]

    def get(self, request):
        frm = request.query_params.get("from")
        to = request.query_params.get("to")
        qs_appts = Appointment.objects.filter(status=AppointmentStatus.COMPLETED, paid_at__isnull=False)
        qs_expenses = Expense.objects.all()
        if frm:
            qs_appts = qs_appts.filter(paid_at__gte=frm)
            qs_expenses = qs_expenses.filter(date__gte=frm)
        if to:
            qs_appts = qs_appts.filter(paid_at__lte=to)
            qs_expenses = qs_expenses.filter(date__lte=to)

        income: dict[str, Decimal] = defaultdict(lambda: Decimal(0))
        tips: dict[str, Decimal] = defaultdict(lambda: Decimal(0))
        for a in qs_appts.values("amount_paid", "tip_amount", "currency"):
            if not a["currency"]:
                continue
            income[a["currency"]] += a["amount_paid"] or Decimal(0)
            tips[a["currency"]] += a["tip_amount"] or Decimal(0)

        expenses: dict[str, Decimal] = defaultdict(lambda: Decimal(0))
        for e in qs_expenses.values("amount", "currency"):
            expenses[e["currency"]] += e["amount"] or Decimal(0)

        currencies = set(income) | set(tips) | set(expenses)
        net = {c: (income[c] + tips[c] - expenses[c]) for c in currencies}

        return Response(
            {
                "count": qs_appts.count(),
                "income": {k: float(v) for k, v in income.items()},
                "tips": {k: float(v) for k, v in tips.items()},
                "expenses": {k: float(v) for k, v in expenses.items()},
                "net": {k: float(v) for k, v in net.items()},
            }
        )
