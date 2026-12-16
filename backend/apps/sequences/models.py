import os
import uuid

from django.conf import settings
from django.db import models

from apps.activity.numbering import assign_number


def sequence_file_path(instance, filename):
    return f"sequences/{instance.id}/{filename}"


class Sequence(models.Model):
    """A previously generated DNA data file plus its sample metadata.

    GeneThread never sequences DNA; it stores and visualizes existing files. Original
    files are immutable once stored (no replace endpoint) and carry a SHA-256 hash.
    """

    class Format(models.TextChoices):
        FASTA = "fasta", "FASTA"
        FASTQ = "fastq", "FASTQ"
        BAM = "bam", "BAM"
        CRAM = "cram", "CRAM"
        VCF = "vcf", "VCF / gVCF"
        MARKERS = "markers", "Marker table (CSV/TSV)"
        UNKNOWN = "unknown", "Unknown"

    class IndexStatus(models.TextChoices):
        NONE = "none", "Not indexed"
        PENDING = "pending", "Queued"
        RUNNING = "running", "Indexing"
        READY = "ready", "Ready"
        FAILED = "failed", "Failed"
        NOT_APPLICABLE = "n/a", "Not applicable"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    number = models.PositiveIntegerField(unique=True, editable=False)
    title = models.CharField(max_length=200, blank=True)
    subject_first_name = models.CharField(max_length=120, blank=True)
    subject_last_name = models.CharField(max_length=120, blank=True)
    case = models.ForeignKey(
        "cases.Case", null=True, blank=True, on_delete=models.SET_NULL, related_name="sequences"
    )
    # Derived, never typed in: see apps/sequences/codis.py (e.g. 20200218JB2-C103452).
    codis_specimen_id = models.CharField("CODIS Specimen ID", max_length=64, blank=True, editable=False,
                                         db_index=True)
    blood_type = models.CharField(max_length=8, blank=True)
    dna_type = models.CharField(max_length=64, blank=True)
    collection_date = models.DateField(null=True, blank=True)
    received_date = models.DateField(null=True, blank=True)
    reference_build = models.CharField(max_length=64, blank=True)
    details = models.TextField(blank=True)

    format = models.CharField(max_length=16, choices=Format.choices, default=Format.UNKNOWN)
    compressed = models.BooleanField(default=False)
    file = models.FileField(upload_to=sequence_file_path, blank=True, max_length=400)
    external_path = models.CharField(
        max_length=500, blank=True,
        help_text="Read-only path to a large file kept outside managed storage (e.g. sample data).",
    )
    original_filename = models.CharField(max_length=255, blank=True)
    file_size = models.BigIntegerField(default=0)
    sha256 = models.CharField(max_length=64, blank=True)

    index_status = models.CharField(max_length=16, choices=IndexStatus.choices, default=IndexStatus.NONE)
    index_progress = models.FloatField(default=0)
    index_error = models.TextField(blank=True)
    contigs = models.JSONField(default=list, blank=True)  # [{name, length}]
    total_bases = models.BigIntegerField(default=0)

    # STR marker profile (see str_markers.py): {"D8S1179": ["13", "15"], "AMEL": ["X", "Y"], ...}
    str_profile = models.JSONField(default=dict, blank=True)
    str_profile_source = models.CharField(max_length=120, blank=True)
    str_profile_updated_at = models.DateTimeField(null=True, blank=True)

    is_synthetic = models.BooleanField(default=False)
    is_reference_sample = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    SPECIMEN_FIELDS = {"case", "case_id", "collection_date", "subject_first_name", "subject_last_name"}

    def save(self, *args, **kwargs):
        from .codis import assign_specimen_ids

        assign_number(self, 1000)
        update_fields = kwargs.get("update_fields")
        relevant = update_fields is None or bool(self.SPECIMEN_FIELDS & set(update_fields))
        old_case = None
        if relevant and not self._state.adding:
            old_case = Sequence.objects.filter(pk=self.pk).values_list("case_id", flat=True).first()
        super().save(*args, **kwargs)
        if relevant:
            assign_specimen_ids(self.case_id)
            if old_case and old_case != self.case_id:
                assign_specimen_ids(old_case)
            self.codis_specimen_id = (Sequence.objects.filter(pk=self.pk)
                                      .values_list("codis_specimen_id", flat=True).first() or "")

    def delete(self, *args, **kwargs):
        from .codis import assign_specimen_ids

        case_id = self.case_id
        result = super().delete(*args, **kwargs)
        assign_specimen_ids(case_id)
        return result

    @property
    def data_path(self):
        if self.external_path:
            return self.external_path
        return self.file.path if self.file else ""

    @property
    def fai_path(self):
        return os.path.join(settings.MEDIA_ROOT, "indexes", f"{self.id}.fai")

    @property
    def subject_display(self):
        name = ", ".join(p for p in [self.subject_last_name, self.subject_first_name] if p)
        return name or self.title

    def __str__(self):
        return f"Sequence {self.number}"


def detect_format(filename):
    name = filename.lower()
    compressed = name.endswith(".gz")
    if compressed:
        name = name[:-3]
    ext = os.path.splitext(name)[1]
    fmt = {
        ".fasta": "fasta", ".fa": "fasta", ".fna": "fasta",
        ".fastq": "fastq", ".fq": "fastq",
        ".bam": "bam", ".cram": "cram",
        ".vcf": "vcf", ".gvcf": "vcf",
        ".csv": "markers", ".tsv": "markers", ".txt": "markers",
    }.get(ext, "unknown")
    return fmt, compressed, ext
