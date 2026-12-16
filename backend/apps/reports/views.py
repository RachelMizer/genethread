import hashlib
import io

from django.core.files.base import ContentFile
from pypdf import PdfReader
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.accounts.permissions import is_manager
from apps.activity.audit import audit
from apps.common.files import stream_file
from .models import Report
from .pdf import compile_pdf

KIND_MODELS = None


def kind_models():
    from apps.cases.models import Case
    from apps.comparisons.models import Comparison
    from apps.notes.models import Note
    from apps.sequences.models import Sequence
    from apps.trees.models import Tree

    return {"case": Case, "sequence": Sequence, "note": Note, "tree": Tree, "comparison": Comparison}


class ReportSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, default="")

    class Meta:
        model = Report
        fields = ["id", "title", "spread", "tabs", "sha256", "page_count", "status",
                  "created_by_name", "created_at"]


class CompileSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    spread = serializers.UUIDField(required=False, allow_null=True)
    tabs = serializers.ListField(child=serializers.DictField(), min_length=1, max_length=50)


class ReportViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = ReportSerializer

    def get_queryset(self):
        qs = Report.objects.select_related("created_by")
        if not is_manager(self.request.user):
            qs = qs.filter(created_by=self.request.user)
        status = self.request.query_params.get("status")
        if status:
            qs = qs.filter(status=status)
        return qs

    @action(detail=False, methods=["post"])
    def compile(self, request):
        ser = CompileSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        models = kind_models()
        items, tabs = [], []
        for t in ser.validated_data["tabs"]:
            kind, ref = t.get("type"), t.get("ref")
            if kind not in models or not ref:
                continue
            obj = models[kind].objects.filter(pk=ref).first()
            if obj is None:
                continue
            if getattr(obj, "archived_at", None) and not is_manager(request.user):
                continue  # archived items are visible only to site managers
            items.append((kind, obj, t.get("title", "")))
            tabs.append({"type": kind, "ref": str(ref), "title": t.get("title", "")})
        if not items:
            raise serializers.ValidationError({"tabs": "Choose at least one tab with content to print."})
        title = ser.validated_data["title"]
        pdf = compile_pdf(items, title, request.user)
        digest = hashlib.sha256(pdf).hexdigest()
        report = Report(title=title, tabs=tabs, sha256=digest, created_by=request.user,
                        spread_id=ser.validated_data.get("spread"),
                        page_count=len(PdfReader(io.BytesIO(pdf)).pages))
        report.file.save("report.pdf", ContentFile(pdf), save=False)
        report.save()
        audit(request.user, "report.export", "report", report.pk,
              {"tabs": [f"{t['type']}:{t['ref']}" for t in tabs], "sha256": digest})
        return Response(ReportSerializer(report).data, status=201)

    @action(detail=True, methods=["get"])
    def pdf(self, request, pk=None):
        report = self.get_object()
        audit(request.user, "report.view", "report", report.pk)
        safe = "".join(c if c.isalnum() or c in "-_ " else "_" for c in report.title).strip() or "report"
        return stream_file(report.file.path, f"{safe}.pdf", inline=True, content_type="application/pdf")

    @action(detail=True, methods=["post"])
    def spool(self, request, pk=None):
        report = self.get_object()
        report.status = request.data.get("status", "spooled")
        if report.status not in dict(Report.Status.choices):
            raise serializers.ValidationError({"status": "Invalid status."})
        Report.objects.filter(pk=report.pk).update(status=report.status)
        audit(request.user, f"report.{report.status}", "report", report.pk)
        return Response(ReportSerializer(report).data)
