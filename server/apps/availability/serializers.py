from rest_framework import serializers

from .models import AvailabilityException, AvailabilityWindow


class AvailabilityWindowSerializer(serializers.ModelSerializer):
    dayOfWeek = serializers.IntegerField(source="day_of_week", min_value=0, max_value=6)
    startTime = serializers.TimeField(source="start_time", format="%H:%M")
    endTime = serializers.TimeField(source="end_time", format="%H:%M")

    class Meta:
        model = AvailabilityWindow
        fields = ("id", "dayOfWeek", "startTime", "endTime")


class AvailabilityExceptionSerializer(serializers.ModelSerializer):
    startTime = serializers.TimeField(source="start_time", format="%H:%M", required=False, allow_null=True)
    endTime = serializers.TimeField(source="end_time", format="%H:%M", required=False, allow_null=True)

    class Meta:
        model = AvailabilityException
        fields = ("id", "date", "startTime", "endTime", "type", "reason")
