from rest_framework import serializers

from .models import Case


class CaseSerializer(serializers.ModelSerializer):
    subject_display = serializers.CharField(read_only=True)
    has_file = serializers.SerializerMethodField()
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, default="")

    class Meta:
        model = Case
        fields = [
            "id", "case_number", "title", "subject_last_name", "subject_first_name",
            "subject_display", "agency", "jurisdiction", "case_type", "legal_basis", "status",
            "description", "original_filename", "file_sha256", "file_size", "has_file",
            "is_synthetic", "created_by_name", "created_at", "updated_at",
        ]
        read_only_fields = [
            "original_filename", "file_sha256", "file_size", "is_synthetic", "created_at",
            "updated_at",
        ]

    def get_has_file(self, obj):
        return bool(obj.file)
