from rest_framework import serializers

from .models import Currency, Expense


class ExpenseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Expense
        fields = ("id", "amount", "currency", "category", "description", "date", "created_at")
        read_only_fields = ("created_at",)

    def validate_currency(self, value):
        if value not in Currency.values:
            raise serializers.ValidationError("Moneda inválida")
        return value
