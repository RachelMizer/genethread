from rest_framework import serializers

from .models import PasswordChangeRequest, User


class UserSerializer(serializers.ModelSerializer):
    is_manager = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id", "username", "first_name", "last_name", "email", "role", "is_manager",
            "date_joined", "last_login",
        ]
        read_only_fields = fields


class PasswordChangeRequestSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = PasswordChangeRequest
        fields = ["id", "username", "reason", "status", "created_at", "resolved_at"]
        read_only_fields = ["id", "username", "status", "created_at", "resolved_at"]
