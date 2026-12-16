from rest_framework import serializers

from .models import Spread

TAB_TYPES = {"blank", "sequence", "case", "note", "tree", "comparison"}


class SpreadSerializer(serializers.ModelSerializer):
    case_number = serializers.CharField(source="case.case_number", read_only=True, default=None)
    tab_count = serializers.SerializerMethodField()
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, default="")

    class Meta:
        model = Spread
        fields = ["id", "number", "name", "case", "case_number", "state", "tab_count",
                  "created_by_name", "created_at", "updated_at"]
        read_only_fields = ["number", "created_at", "updated_at"]

    def get_tab_count(self, obj):
        return len((obj.state or {}).get("tabs", []))

    def validate_state(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("state must be an object.")
        tabs = value.get("tabs", [])
        if not isinstance(tabs, list) or len(tabs) > 50:
            raise serializers.ValidationError("tabs must be a list of at most 50 tabs.")
        for t in tabs:
            if not isinstance(t, dict) or t.get("type") not in TAB_TYPES or not t.get("id"):
                raise serializers.ValidationError("Invalid tab.")
        return value
