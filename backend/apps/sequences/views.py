import os

from django.conf import settings
from django.db.models import Q
from rest_framework import parsers, serializers, status
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.activity.audit import audit
from apps.common.files import safe_name
from apps.common.viewsets import AuditedModelViewSet
from genethread.jobs import dispatch
from . import fasta, previews, str_markers
from .models import Sequence, detect_format
from .serializers import SequenceSerializer
from .tasks import index_sequence

MAGIC_OK = {
    "fasta": lambda h: h.lstrip().startswith(b">"),
    "fastq": lambda h: h.lstrip().startswith(b"@"),
    "bam": lambda h: h.startswith(b"\x1f\x8b"),
    "cram": lambda h: h.startswith(b"CRAM"),
    "vcf": lambda h: h.startswith(b"##fileformat=VCF"),
    "markers": lambda h: b"\x00" not in h,
}


class SequenceViewSet(AuditedModelViewSet):
    serializer_class = SequenceSerializer
    access_kind = "sequence"
    parser_classes = [parsers.JSONParser, parsers.MultiPartParser, parsers.FormParser]

    def get_queryset(self):
        qs = Sequence.objects.select_related("case", "created_by")
        q = self.request.query_params.get("search")
        if q:
            cond = (
                Q(title__icontains=q) | Q(subject_last_name__icontains=q)
                | Q(subject_first_name__icontains=q) | Q(codis_specimen_id__icontains=q)
                | Q(case__case_number__icontains=q) | Q(original_filename__icontains=q)
            )
            if q.isdigit():
                cond |= Q(number=int(q))
            qs = qs.filter(cond)
        return qs

    def perform_create(self, serializer):
        upload = self.request.FILES.get("file")
        if upload is None:
            raise serializers.ValidationError({"file": "Choose a sequence file to upload."})
        name = safe_name(upload.name)
        fmt, compressed, ext = detect_format(name)
        allowed = settings.GENETHREAD["SEQUENCE_EXTENSIONS"]
        if ext not in allowed:
            raise serializers.ValidationError(
                {"file": f"Unsupported file type. Accepted: {', '.join(allowed)} (optionally .gz)."}
            )
        if upload.size > settings.GENETHREAD["MAX_UPLOAD_BYTES"]:
            raise serializers.ValidationError({"file": "File exceeds the upload size limit."})
        head = upload.read(64)
        upload.seek(0)
        check = (lambda h: h.startswith(b"\x1f\x8b")) if (compressed and fmt != "bam") else MAGIC_OK.get(fmt)
        if check and not check(head):
            raise serializers.ValidationError(
                {"file": f"File content does not look like a valid {fmt.upper()} file."}
            )
        upload.name = name
        obj = serializer.save(
            created_by=self.request.user, file=upload, original_filename=name,
            format=fmt, compressed=compressed, file_size=upload.size, index_status="pending",
        )
        audit(self.request.user, "sequence.upload", "sequence", obj.pk,
              {"format": fmt, "size": upload.size})
        dispatch(index_sequence, str(obj.pk))

    # ---------- data access ----------
    def _fasta_entry(self, seq, contig):
        if seq.format != "fasta" or seq.index_status != "ready":
            raise serializers.ValidationError({"detail": "Sequence data is not indexed yet."})
        entries = fasta.read_fai(seq.fai_path)
        if not entries:
            raise serializers.ValidationError({"detail": "Index missing."})
        if not contig:
            return entries[0], entries
        for e in entries:
            if e.name == contig:
                return e, entries
        raise serializers.ValidationError({"contig": "Unknown contig."})

    @action(detail=True, methods=["get"])
    def contigs(self, request, pk=None):
        seq = self.get_object()
        return Response({"contigs": seq.contigs, "total_bases": seq.total_bases})

    @action(detail=True, methods=["get"])
    def region(self, request, pk=None):
        seq = self.get_object()
        entry, _ = self._fasta_entry(seq, request.query_params.get("contig"))
        try:
            start = int(request.query_params.get("start", 0))
            end = int(request.query_params.get("end", start + 5000))
        except ValueError:
            raise serializers.ValidationError({"detail": "start/end must be integers."})
        max_bases = settings.GENETHREAD["MAX_REGION_BASES"]
        start = max(0, min(start, entry.length - 1))
        end = max(start + 1, min(end, entry.length, start + max_bases))
        bases = fasta.fetch(seq.data_path, entry, start, end)
        audit(request.user, "sequence.region_view", "sequence", seq.pk,
              {"contig": entry.name, "start": start, "end": end})
        return Response({"contig": entry.name, "length": entry.length, "start": start,
                         "end": end, "bases": bases})

    @action(detail=True, methods=["get"])
    def overview(self, request, pk=None):
        seq = self.get_object()
        entry, _ = self._fasta_entry(seq, request.query_params.get("contig"))
        bins = int(request.query_params.get("bins", 300))
        return Response({"contig": entry.name, "length": entry.length,
                         "bins": fasta.overview(seq.data_path, entry, bins)})

    @action(detail=True, methods=["get"])
    def preview(self, request, pk=None):
        seq = self.get_object()
        path = seq.data_path
        if not path or not os.path.exists(path):
            return Response({"kind": "unavailable"})
        if seq.format == "fastq":
            return Response(previews.fastq_preview(path, seq.compressed))
        if seq.format in ("vcf", "markers"):
            return Response(previews.table_preview(path, seq.compressed, seq.format))
        if seq.format in ("bam", "cram"):
            return Response({"kind": "binary", "message": (
                "Aligned reads are stored and checksummed. Viewing BAM/CRAM requires the "
                "isolated analysis pipeline (planned, Phase 3)."
            )})
        if seq.format == "fasta" and seq.compressed:
            return Response({"kind": "binary", "message": (
                "Compressed FASTA is stored as-is. Upload an uncompressed FASTA to browse it."
            )})
        return Response({"kind": "fasta"})

    # ---------- STR marker profile ----------
    @action(detail=True, methods=["get", "put"], url_path="str-profile")
    def str_profile(self, request, pk=None):
        """GET: the profile as CSV (?format=csv) or JSON. PUT: set it from JSON
        {"profile": {...}} or an uploaded CSV/TSV file (Marker, Allele 1, Allele 2).
        PUT {"profile": {}} clears it. Editing requires owner or site manager."""
        seq = self.get_object()  # object permission covers PUT (owner/manager)
        if request.method == "GET":
            if request.query_params.get("download") == "1":
                resp = HttpResponse(str_markers.profile_to_csv(seq.str_profile), content_type="text/csv")
                resp["Content-Disposition"] = f'attachment; filename="sequence_{seq.number}_str_profile.csv"'
                return resp
            return Response({"profile": seq.str_profile, "source": seq.str_profile_source,
                             "panel": str_markers.PANEL, "loci": str_markers.LOCI})
        upload = request.FILES.get("file")
        try:
            if upload is not None:
                if upload.size > 256 * 1024:
                    raise str_markers.ProfileError("Profile files must be under 256 KB.")
                profile = str_markers.parse_profile_csv(upload.read().decode("utf-8-sig", "replace"))
                source = f"CSV upload: {safe_name(upload.name)}"[:120]
            else:
                profile = str_markers.normalize_profile(request.data.get("profile", {}))
                source = (request.data.get("source") or "Entered manually")[:120] if profile else ""
        except str_markers.ProfileError as exc:
            raise serializers.ValidationError({"detail": str(exc)})
        seq.str_profile, seq.str_profile_source = profile, source
        seq.str_profile_updated_at = timezone.now() if profile else None
        seq.save(update_fields=["str_profile", "str_profile_source", "str_profile_updated_at", "updated_at"])
        audit(request.user, "sequence.str_profile_set" if profile else "sequence.str_profile_cleared",
              "sequence", seq.pk, {"loci": len(profile), "source": source[:60]})
        return Response(SequenceSerializer(seq).data)

    @action(detail=True, methods=["post"])
    def reindex(self, request, pk=None):
        seq = self.get_object()
        if not request.user.is_manager:
            return Response({"detail": "Only site managers can re-index."}, status=status.HTTP_403_FORBIDDEN)
        Sequence.objects.filter(pk=seq.pk).update(index_status="pending", index_progress=0)
        dispatch(index_sequence, str(seq.pk))
        return Response({"status": "pending"})
