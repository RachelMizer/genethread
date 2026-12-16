import uuid

from django.conf import settings
from django.db import models


def report_path(instance, filename):
    return f"reports/{instance.id}/{filename}"


class Report(models.Model):
    """A compiled PDF of one or more spread tabs. Never mutated after creation."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Preview"
        SPOOLED = "spooled", "In print spool"
        PRINTED = "printed", "Printed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=200)
    spread = models.ForeignKey("spreads.Spread", null=True, blank=True, on_delete=models.SET_NULL)
    tabs = models.JSONField(default=list)
    file = models.FileField(upload_to=report_path, max_length=400)
    sha256 = models.CharField(max_length=64)
    page_count = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
