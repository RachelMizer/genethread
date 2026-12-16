from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.accounts.permissions import is_manager
from apps.activity.audit import audit
from apps.common.archive import purge_archives
from apps.common.files import stream_file
from apps.common.viewsets import AuditedModelViewSet
from .models import Note
from .serializers import NoteListSerializer, NoteSerializer


class NoteViewSet(AuditedModelViewSet):
    access_kind = "note"

    def get_serializer_class(self):
        return NoteListSerializer if self.action == "list" else NoteSerializer

    def get_queryset(self):
        qs = Note.objects.select_related("case", "created_by", "archived_by")
        manager = is_manager(self.request.user)
        if not manager:
            # The archive is visible only to site managers: to everyone else an archived
            # note no longer exists (404 on open, edit, download, restore).
            qs = qs.filter(archived_at__isnull=True)
        if self.action == "list":
            # ?archived=1 lists the archive (site managers only); otherwise archived notes are hidden.
            if self.request.query_params.get("archived") == "1":
                if not manager:
                    raise PermissionDenied("Only site managers can view the archive.")
                qs = qs.filter(archived_at__isnull=False).order_by("archived_at")
            else:
                qs = qs.filter(archived_at__isnull=True)
        q = self.request.query_params.get("search")
        if q:
            cond = Q(title__icontains=q) | Q(content_md__icontains=q) | Q(case__case_number__icontains=q)
            if q.isdigit():
                cond |= Q(number=int(q))
            qs = qs.filter(cond)
        return qs

    def list(self, request, *args, **kwargs):
        if request.query_params.get("archived") == "1":
            purge_archives()  # the archive view never shows anything past its retention
        return super().list(request, *args, **kwargs)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        """Send a note to the archive (owner or site manager). Only site managers can see
        the archive or restore from it; items are purged after ARCHIVE_DAYS."""
        note = self.get_object()
        if note.archived_at:
            raise serializers.ValidationError({"detail": "This note is already archived."})
        note.archived_at = timezone.now()
        note.archived_by = request.user
        Note.objects.filter(pk=note.pk).update(archived_at=note.archived_at, archived_by=request.user)
        audit(request.user, "note.archive", "note", note.pk)
        return Response(NoteSerializer(note).data)

    @action(detail=True, methods=["post"])
    def restore(self, request, pk=None):
        if not is_manager(request.user):
            raise PermissionDenied("Only site managers can restore archived items.")
        note = self.get_object()
        if not note.archived_at:
            raise serializers.ValidationError({"detail": "This note is not archived."})
        note.archived_at = None
        note.archived_by = None
        Note.objects.filter(pk=note.pk).update(archived_at=None, archived_by=None)
        audit(request.user, "note.restore", "note", note.pk)
        return Response(NoteSerializer(note).data)

    @action(detail=True, methods=["get"])
    def download(self, request, pk=None):
        note = self.get_object()
        note.write_md_file()
        audit(request.user, "note.export", "note", note.pk)
        fname = "".join(c if c.isalnum() or c in "-_ " else "_" for c in note.title).strip() or "note"
        return stream_file(note.md_path, f"{fname}.md", inline=False, content_type="text/markdown")
