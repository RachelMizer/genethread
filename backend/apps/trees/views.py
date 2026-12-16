from django.db import transaction
from django.db.models import Q
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.activity.audit import audit
from apps.common.viewsets import AuditedModelViewSet
from .models import Tree, TreeMember, TreeRelationship
from .serializers import TreeGraphSerializer, TreeListSerializer, TreeSerializer


class TreeViewSet(AuditedModelViewSet):
    access_kind = "tree"

    def get_serializer_class(self):
        return TreeListSerializer if self.action == "list" else TreeSerializer

    def get_queryset(self):
        qs = Tree.objects.select_related("case", "created_by").prefetch_related("members", "relationships")
        q = self.request.query_params.get("search")
        if q:
            cond = (Q(name__icontains=q) | Q(case__case_number__icontains=q)
                    | Q(members__last_name__icontains=q) | Q(members__first_name__icontains=q))
            if q.isdigit():
                cond |= Q(number=int(q))
            qs = qs.filter(cond).distinct()
        return qs

    @action(detail=True, methods=["put"])
    def graph(self, request, pk=None):
        """Replace the tree's members and relationships with the posted graph."""
        tree = self.get_object()
        ser = TreeGraphSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        with transaction.atomic():
            if "name" in data:
                tree.name = data["name"]
            if "viewport" in data:
                tree.viewport = data["viewport"]
            tree.save()
            # ids are client-generated UUIDs; reuse only rows that belong to this tree
            own_member_ids = set(tree.members.values_list("id", flat=True))
            tree.relationships.all().delete()
            keep = set()
            for m in data["members"]:
                mid = m.pop("id")
                if mid not in own_member_ids and TreeMember.objects.filter(id=mid).exists():
                    raise PermissionError
                TreeMember.objects.update_or_create(id=mid, tree=tree, defaults=m)
                keep.add(mid)
            tree.members.exclude(id__in=keep).delete()
            for r in data["relationships"]:
                rid = r.pop("id")
                TreeRelationship.objects.create(id=rid, tree=tree, **r)
        audit(request.user, "tree.update", "tree", tree.pk,
              {"members": len(data["members"]), "relationships": len(data["relationships"])})
        tree.refresh_from_db()
        return Response(TreeSerializer(tree).data)

    def handle_exception(self, exc):
        if isinstance(exc, PermissionError):
            return Response({"detail": "Member id belongs to another tree."}, status=400)
        return super().handle_exception(exc)
