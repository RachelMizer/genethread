from django.db.models import Q
from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.activity.audit import audit
from apps.common.viewsets import AuditedModelViewSet
from . import compare
from .models import Comparison
from .serializers import ComparisonListSerializer, ComparisonSerializer


def run_comparison(obj):
    obj.result = compare.run(obj)
    obj.method_version = compare.METHOD_VERSION
    obj.run_at = timezone.now()
    Comparison.objects.filter(pk=obj.pk).update(result=obj.result, method_version=obj.method_version,
                                                run_at=obj.run_at)
    return obj


class ComparisonViewSet(AuditedModelViewSet):
    access_kind = "comparison"

    def get_serializer_class(self):
        return ComparisonListSerializer if self.action == "list" else ComparisonSerializer

    def get_queryset(self):
        qs = Comparison.objects.select_related("left", "right", "case", "created_by", "left__case", "right__case")
        q = self.request.query_params.get("search")
        if q:
            cond = (Q(name__icontains=q) | Q(case__case_number__icontains=q)
                    | Q(left__subject_last_name__icontains=q) | Q(left__subject_first_name__icontains=q)
                    | Q(right__subject_last_name__icontains=q) | Q(right__subject_first_name__icontains=q)
                    | Q(left__codis_specimen_id__icontains=q) | Q(right__codis_specimen_id__icontains=q))
            if q.isdigit():
                cond |= Q(number=int(q)) | Q(left__number=int(q)) | Q(right__number=int(q))
            qs = qs.filter(cond)
        seq = self.request.query_params.get("sequence")
        if seq:
            qs = qs.filter(Q(left_id=seq) | Q(right_id=seq))
        return qs

    def perform_create(self, serializer):
        left, right = serializer.validated_data["left"], serializer.validated_data["right"]
        extra = {"created_by": self.request.user}
        if not serializer.validated_data.get("case"):
            extra["case"] = left.case or right.case
        if not serializer.validated_data.get("name"):
            extra["name"] = f"{left.subject_display} vs {right.subject_display}"[:200]
        obj = serializer.save(**extra)
        run_comparison(obj)
        audit(self.request.user, "comparison.create", "comparison", obj.pk,
              {"left": left.number, "right": right.number, "hypothesis": obj.hypothesis})

    def perform_update(self, serializer):
        obj = serializer.save()
        if "hypothesis" in serializer.validated_data:
            run_comparison(obj)  # the assessment depends on the hypothesis
        audit(self.request.user, "comparison.update", "comparison", obj.pk,
              {"fields": sorted(serializer.validated_data.keys())})

    @action(detail=True, methods=["post"])
    def rerun(self, request, pk=None):
        """Recompute with the sequences' current data (e.g. after a profile was added)."""
        obj = self.get_object()
        self.check_object_permissions(request, obj)
        run_comparison(obj)
        audit(request.user, "comparison.rerun", "comparison", obj.pk, {"method": compare.METHOD_VERSION})
        return Response(ComparisonSerializer(obj).data)
