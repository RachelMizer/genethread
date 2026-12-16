from rest_framework import serializers

from .models import Note


class NoteSerializer(serializers.ModelSerializer):
    case_number = serializers.CharField(source="case.case_number", read_only=True, default=None)
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, default="")
    archived_by_name = serializers.CharField(source="archived_by.username", read_only=True, default="")
    purge_at = serializers.DateTimeField(read_only=True)

    class Meta:
        model = Note
        fields = ["id", "number", "title", "content_md", "case", "case_number",
                  "created_by_name", "created_at", "updated_at", "archived_at",
                  "archived_by_name", "purge_at"]
        read_only_fields = ["number", "created_at", "updated_at", "archived_at"]


class NoteListSerializer(NoteSerializer):
    class Meta(NoteSerializer.Meta):
        fields = [f for f in NoteSerializer.Meta.fields if f != "content_md"]
