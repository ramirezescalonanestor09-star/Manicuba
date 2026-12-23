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


class InsightsView(APIView):
    """GET /api/cash/insights/?days=30: como va el negocio, en pocas cifras."""

    permission_classes = [IsAuthenticated, IsTenantUser]

    def get(self, request):
        from datetime import timedelta

        from apps.requests.models import RequestStatus, ServiceRequest

        try:
            days = max(7, min(int(request.query_params.get("days", 30)), 365))
        except ValueError:
            days = 30
        since = timezone.now() - timedelta(days=days)

        reqs = list(ServiceRequest.objects.filter(created_at__gte=since).values_list("status", flat=True))
        accepted = sum(1 for s in reqs if s == RequestStatus.ACCEPTED)
        answered = sum(1 for s in reqs if s in (RequestStatus.ACCEPTED, RequestStatus.REJECTED))

        appts = list(
            Appointment.objects.select_related("service")
            .filter(start_at__gte=since, start_at__lte=timezone.now())
        )
        done = [a for a in appts if a.status == AppointmentStatus.COMPLETED]
        no_show = sum(1 for a in appts if a.status == AppointmentStatus.NO_SHOW)
        cancelled = sum(1 for a in appts if a.status == AppointmentStatus.CANCELLED)

        by_service: dict[tuple[str, str], dict] = {}
        by_day = [0] * 7
        clients = defaultdict(int)
        for a in done:
            name = a.service.name if a.service_id else "A medida"
            row = by_service.setdefault(
                (name, a.currency or ""), {"name": name, "currency": a.currency, "count": 0, "income": Decimal(0)}
            )
            row["count"] += 1
            row["income"] += a.amount_paid or Decimal(0)
            by_day[(timezone.localtime(a.start_at).weekday() + 1) % 7] += 1  # 0 = domingo
            clients[a.client_id] += 1

        top = sorted(by_service.values(), key=lambda r: (r["income"], r["count"]), reverse=True)[:5]
        return Response({
            "days": days,
            "requests": len(reqs),
            "accepted": accepted,
            "acceptRate": round(100 * accepted / answered) if answered else None,
            "completed": len(done),
            "noShow": no_show,
            "cancelled": cancelled,
            "noShowRate": round(100 * no_show / (len(done) + no_show)) if done or no_show else None,
            "clients": len(clients),
            "returning": sum(1 for n in clients.values() if n > 1),
            "topServices": [{**r, "income": float(r["income"])} for r in top],
            "byWeekday": by_day,
        })
