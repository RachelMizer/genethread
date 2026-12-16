import uuid

from django.conf import settings
from django.db import models


def case_file_path(instance, filename):
    return f"cases/{instance.id}/{filename}"


class Case(models.Model):
    """A case file sent by law enforcement (usually a PDF)."""

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        ACTIVE = "active", "Active investigation"
        REVIEW = "review", "Under review"
        CLOSED = "closed", "Closed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    case_number = models.CharField(max_length=64, unique=True)
    title = models.CharField(max_length=200, blank=True)
    subject_last_name = models.CharField(max_length=120, blank=True)
    subject_first_name = models.CharField(max_length=120, blank=True)
    agency = models.CharField(max_length=200, blank=True)
    jurisdiction = models.CharField(max_length=200, blank=True)
    case_type = models.CharField(max_length=120, blank=True)
    legal_basis = models.CharField(max_length=300, blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.OPEN)
    description = models.TextField(blank=True)

    file = models.FileField(upload_to=case_file_path, blank=True, max_length=400)
    original_filename = models.CharField(max_length=255, blank=True)
    file_sha256 = models.CharField(max_length=64, blank=True)
    file_size = models.BigIntegerField(default=0)

    is_synthetic = models.BooleanField(default=False, help_text="Synthetic demo data")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def subject_display(self):
        if self.subject_last_name or self.subject_first_name:
            return ", ".join(p for p in [self.subject_last_name, self.subject_first_name] if p)
        return self.title

    def __str__(self):
        return f"Case {self.case_number}"
