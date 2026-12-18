from rest_framework import serializers

from .models import QuoteTemplate


class QuoteTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = QuoteTemplate
        fields = ("id", "name", "body")
