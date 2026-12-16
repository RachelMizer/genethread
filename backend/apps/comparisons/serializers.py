from rest_framework import serializers

from apps.sequences.models import Sequence
from .models import Comparison


class SideSerializer(serializers.ModelSerializer):
    case_number = serializers.CharField(source="case.case_number", read_only=True, default=None)

    class Meta:
        model = Sequence
        fields = ["id", "number", "subject_display", "subject_first_name", "subject_last_name",
                  "codis_specimen_id", "case", "case_number", "dna_type", "collection_date",
                  "format", "index_status", "is_synthetic", "is_reference_sample", "str_profile_source"]


class ComparisonListSerializer(serializers.ModelSerializer):
    left_label = serializers.SerializerMethodField()
    right_label = serializers.SerializerMethodField()
    case_number = serializers.CharField(source="case.case_number", read_only=True, default=None)
    hypothesis_display = serializers.CharField(source="get_hypothesis_display", read_only=True)
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, default="")
    share_any = serializers.SerializerMethodField()

    class Meta:
        model = Comparison
        fields = ["id", "number", "name", "left", "right", "left_label", "right_label", "hypothesis",
                  "hypothesis_display", "case", "case_number", "created_by_name", "created_at",
                  "updated_at", "run_at", "share_any"]

    def _label(self, s):
        return f"SEQ {s.number} · {s.subject_display}"

    def get_left_label(self, obj):
        return self._label(obj.left)

    def get_right_label(self, obj):
        return self._label(obj.right)

    def get_share_any(self, obj):
        s = (obj.result or {}).get("str", {}).get("summary", {})
        return f"{s.get('share_any', 0)}/{s.get('compared_loci', 0)}" if s.get("compared_loci") else ""


class ComparisonSerializer(ComparisonListSerializer):
    left_detail = SideSerializer(source="left", read_only=True)
    right_detail = SideSerializer(source="right", read_only=True)

    class Meta(ComparisonListSerializer.Meta):
        fields = ComparisonListSerializer.Meta.fields + [
            "left_detail", "right_detail", "notes", "result", "method_version"]
        read_only_fields = ["number", "result", "method_version", "run_at"]

    def validate(self, attrs):
        left = attrs.get("left", getattr(self.instance, "left", None))
        right = attrs.get("right", getattr(self.instance, "right", None))
        if left and right and left.pk == right.pk:
            raise serializers.ValidationError({"right": "Choose two different sequences."})
        if self.instance and ("left" in attrs or "right" in attrs):
            if attrs.get("left", left) != self.instance.left or attrs.get("right", right) != self.instance.right:
                raise serializers.ValidationError(
                    {"detail": "The sequences of a saved comparison cannot be changed. Create a new comparison."})
        return attrs
