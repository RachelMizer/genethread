import os
import uuid
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.activity.numbering import assign_number


class Note(models.Model):
    """A Markdown note. Content is stored as Markdown and mirrored to a .md file."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    number = models.PositiveIntegerField(unique=True, editable=False)
    title = models.CharField(max_length=200, default="Untitled note")
    content_md = models.TextField(blank=True)
    case = models.ForeignKey(
        "cases.Case", null=True, blank=True, on_delete=models.SET_NULL, related_name="notes"
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    # Archive: hidden from lists/search, restorable until purged after ARCHIVE_DAYS.
    archived_at = models.DateTimeField(null=True, blank=True, db_index=True)
    archived_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def save(self, *args, **kwargs):
        assign_number(self, 1)
        super().save(*args, **kwargs)
        self.write_md_file()

    @property
    def purge_at(self):
        if not self.archived_at:
            return None
        return self.archived_at + timedelta(days=settings.GENETHREAD["ARCHIVE_DAYS"])

    @property
    def md_path(self):
        return os.path.join(settings.MEDIA_ROOT, "notes", f"{self.id}.md")

    def write_md_file(self):
        os.makedirs(os.path.dirname(self.md_path), exist_ok=True)
        with open(self.md_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(self.content_md or "")

    def __str__(self):
        return self.title


def purge_expired_notes():
    """Permanently delete notes archived longer than ARCHIVE_DAYS. Returns ids purged."""
    cutoff = timezone.now() - timedelta(days=settings.GENETHREAD["ARCHIVE_DAYS"])
    expired = list(Note.objects.filter(archived_at__lt=cutoff))
    ids = []
    for note in expired:
        path = note.md_path
        ids.append(note.pk)
        note.delete()
        try:
            os.remove(path)
        except OSError:
            pass
    return ids
