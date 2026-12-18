from django.db import models


class Currency(models.TextChoices):
    CUP = "CUP"
    MLC = "MLC"
    USD = "USD"


class Expense(models.Model):
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3, choices=Currency.choices)
    category = models.CharField(max_length=60, blank=True)
    description = models.CharField(max_length=500, blank=True)
    date = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date"]
        indexes = [models.Index(fields=["-date"])]
