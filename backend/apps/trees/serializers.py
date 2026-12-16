from rest_framework import serializers

from .models import Tree, TreeMember, TreeRelationship


class TreeMemberSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField()

    class Meta:
        model = TreeMember
        exclude = ["tree"]


class TreeRelationshipSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField()
    source = serializers.UUIDField(source="source_id")
    target = serializers.UUIDField(source="target_id")

    class Meta:
        model = TreeRelationship
        exclude = ["tree"]


class TreeSerializer(serializers.ModelSerializer):
    members = TreeMemberSerializer(many=True, read_only=True)
    relationships = TreeRelationshipSerializer(many=True, read_only=True)
    case_number = serializers.CharField(source="case.case_number", read_only=True, default=None)
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, default="")

    class Meta:
        model = Tree
        fields = ["id", "number", "name", "description", "case", "case_number", "viewport",
                  "is_synthetic", "members", "relationships", "created_by_name", "created_at",
                  "updated_at"]
        read_only_fields = ["number", "is_synthetic", "created_at", "updated_at"]


class TreeListSerializer(serializers.ModelSerializer):
    member_count = serializers.IntegerField(source="members.count", read_only=True)
    case_number = serializers.CharField(source="case.case_number", read_only=True, default=None)

    class Meta:
        model = Tree
        fields = ["id", "number", "name", "case", "case_number", "member_count", "is_synthetic",
                  "created_at", "updated_at"]


class TreeGraphSerializer(serializers.Serializer):
    name = serializers.CharField(required=False, max_length=200)
    viewport = serializers.JSONField(required=False)
    members = TreeMemberSerializer(many=True)
    relationships = TreeRelationshipSerializer(many=True)

    def validate(self, data):
        ids = {m["id"] for m in data["members"]}
        for r in data["relationships"]:
            if r["source_id"] not in ids or r["target_id"] not in ids:
                raise serializers.ValidationError("Relationship refers to a member not in the tree.")
            if r["source_id"] == r["target_id"]:
                raise serializers.ValidationError("A member cannot be related to themself.")
        return data
