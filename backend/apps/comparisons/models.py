import uuid

from django.conf import settings
from django.db import models

from apps.activity.numbering import assign_number
from .compare import HYPOTHESES


class Comparison(models.Model):
    """A saved pairwise comparison of two sequences (Tech spec 3.6, ComparisonRun).

    The result is a stored snapshot of the inputs at run time (with their SHA-256 and
    profile source) so it stays reviewable; "Re-run" replaces it and is audited.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    number = models.PositiveIntegerField(unique=True, editable=False)
    name = models.CharField(max_length=200, blank=True)
    left = models.ForeignKey("sequences.Sequence", on_delete=models.PROTECT, related_name="+")
    right = models.ForeignKey("sequences.Sequence", on_delete=models.PROTECT, related_name="+")
    hypothesis = models.CharField(max_length=24, choices=list(HYPOTHESES.items()), default="exploratory")
    case = models.ForeignKey("cases.Case", null=True, blank=True, on_delete=models.SET_NULL,
                             related_name="comparisons")
    notes = models.TextField(blank=True)
    result = models.JSONField(default=dict, blank=True)
    method_version = models.CharField(max_length=40, blank=True)
    run_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL,
                                   related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        assign_number(self, 1)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Comparison {self.number}"
