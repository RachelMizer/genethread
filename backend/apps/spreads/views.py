from django.db.models import Q

from apps.common.viewsets import AuditedModelViewSet
from .models import Spread
from .serializers import SpreadSerializer


class SpreadViewSet(AuditedModelViewSet):
    serializer_class = SpreadSerializer
    access_kind = "spread"

    def get_queryset(self):
        qs = Spread.objects.select_related("case", "created_by")
        q = self.request.query_params.get("search")
        if q:
            cond = Q(name__icontains=q) | Q(case__case_number__icontains=q)
            if q.isdigit():
                cond |= Q(number=int(q))
            qs = qs.filter(cond)
        return qs
