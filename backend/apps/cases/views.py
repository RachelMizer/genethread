from django.conf import settings
from django.db.models import Q
from rest_framework import parsers, serializers
from rest_framework.decorators import action

from apps.activity.audit import audit
from apps.common.files import safe_name, sha256_of_fileobj, stream_file
from apps.common.viewsets import AuditedModelViewSet
from .models import Case
from .serializers import CaseSerializer

PDF_MAGIC = b"%PDF-"


class CaseViewSet(AuditedModelViewSet):
    serializer_class = CaseSerializer
    access_kind = "case"
    parser_classes = [parsers.JSONParser, parsers.MultiPartParser, parsers.FormParser]

    def get_queryset(self):
        qs = Case.objects.select_related("created_by")
        q = self.request.query_params.get("search")
        if q:
            qs = qs.filter(
                Q(case_number__icontains=q) | Q(title__icontains=q)
                | Q(subject_last_name__icontains=q) | Q(subject_first_name__icontains=q)
                | Q(agency__icontains=q)
            )
        return qs

    def perform_create(self, serializer):
        upload = self.request.FILES.get("file")
        extra = {}
        if upload is not None:
            if upload.size > settings.GENETHREAD["MAX_CASE_FILE_BYTES"]:
                raise serializers.ValidationError({"file": "Case file is too large."})
            head = upload.read(5)
            upload.seek(0)
            if head != PDF_MAGIC:
                raise serializers.ValidationError({"file": "Case files must be PDF documents."})
            digest, size = sha256_of_fileobj(upload)
            upload.name = safe_name(upload.name)
            extra = dict(file=upload, original_filename=upload.name, file_sha256=digest, file_size=size)
        obj = serializer.save(created_by=self.request.user, **extra)
        audit(self.request.user, "case.create", "case", obj.pk,
              {"sha256": obj.file_sha256, "size": obj.file_size})

    @action(detail=True, methods=["get"])
    def file(self, request, pk=None):
        case = self.get_object()
        audit(request.user, "case.file_view", "case", case.pk)
        path = case.file.path if case.file else None
        return stream_file(path, case.original_filename or "case.pdf", inline=True,
                           content_type="application/pdf")
