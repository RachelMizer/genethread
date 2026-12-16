from rest_framework import serializers

from .models import Sequence


class SequenceSerializer(serializers.ModelSerializer):
    subject_display = serializers.CharField(read_only=True)
    case_number = serializers.CharField(source="case.case_number", read_only=True, default=None)
    format_display = serializers.CharField(source="get_format_display", read_only=True)
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, default="")
    contig_count = serializers.SerializerMethodField()

    class Meta:
        model = Sequence
        fields = [
            "id", "number", "title", "subject_first_name", "subject_last_name", "subject_display",
            "case", "case_number", "codis_specimen_id", "blood_type", "dna_type", "collection_date",
            "received_date", "reference_build", "details", "format", "format_display",
            "compressed", "original_filename", "file_size", "sha256", "index_status",
            "index_progress", "index_error", "contig_count", "total_bases", "is_synthetic",
            "is_reference_sample", "created_by_name", "created_at", "updated_at",
            "str_profile", "str_profile_source", "str_profile_updated_at",
        ]
        read_only_fields = [
            "number", "codis_specimen_id", "format", "compressed", "original_filename", "file_size", "sha256",
            "index_status", "index_progress", "index_error", "total_bases", "is_synthetic",
            "is_reference_sample", "created_at", "updated_at",
            "str_profile", "str_profile_source", "str_profile_updated_at",
        ]

    def get_contig_count(self, obj):
        return len(obj.contigs or [])
