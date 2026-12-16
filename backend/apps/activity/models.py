import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class AccessEvent(models.Model):
    """A user opened a record. Drives the "recent files" tiles."""

    class Kind(models.TextChoices):
        CASE = "case", "Case"
        SEQUENCE = "sequence", "Sequence"
        TREE = "tree", "Tree"
        NOTE = "note", "Note"
        SPREAD = "spread", "Spread"
        COMPARISON = "comparison", "Comparison"

    id = models.BigAutoField(primary_key=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    kind = models.CharField(max_length=16, choices=Kind.choices)
    object_id = models.UUIDField()
    accessed_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        indexes = [models.Index(fields=["user", "kind", "-accessed_at"])]


class AuditEvent(models.Model):
    """Append-only, hash-chained audit record (tamper-evident).

    Each row stores the SHA-256 of its own content plus the previous row's hash, so any
    edit or deletion breaks the chain (see `verify_audit_chain` management command).
    """

    id = models.BigAutoField(primary_key=True)
    event_id = models.UUIDField(default=uuid.uuid4, editable=False, unique=True)
    timestamp = models.DateTimeField(default=timezone.now, db_index=True)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    actor_username = models.CharField(max_length=150, blank=True)
    action = models.CharField(max_length=64, db_index=True)
    resource_type = models.CharField(max_length=32)
    resource_id = models.CharField(max_length=64, blank=True)
    detail = models.JSONField(default=dict, blank=True)
    prev_hash = models.CharField(max_length=64, blank=True)
    hash = models.CharField(max_length=64)

    class Meta:
        ordering = ["-id"]

    def save(self, *args, **kwargs):
        if self.pk:
            raise RuntimeError("Audit events are append-only.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise RuntimeError("Audit events are append-only.")
