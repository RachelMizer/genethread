"""Site-wide archive retention.

Anything archived is kept for GENETHREAD["ARCHIVE_DAYS"] (default 30) and then purged
permanently. Only site managers can view or restore the archive.

purge_archives() is the single entry point; add a purger here when another record type
gains an archive. It runs automatically (ArchivePurgeMiddleware, at most once an hour),
from the `purge_archive` management command, and from the Celery beat schedule.
"""
import threading
import time

from django.conf import settings

PURGE_INTERVAL_SECONDS = 60 * 60

_lock = threading.Lock()
_last_run = 0.0


def archive_days():
    return settings.GENETHREAD["ARCHIVE_DAYS"]


def purge_archives():
    """Permanently delete every archived item past its retention. Returns {kind: [ids]}."""
    from apps.activity.audit import audit
    from apps.notes.models import purge_expired_notes

    purged = {"note": purge_expired_notes()}
    for kind, ids in purged.items():
        for pk in ids:
            audit(None, f"{kind}.purged", kind, pk, {"retention_days": archive_days()})
    return purged


def purge_archives_if_due():
    """Run purge_archives() if it has not run in the last hour (per server process)."""
    global _last_run
    now = time.monotonic()
    if _last_run and now - _last_run < PURGE_INTERVAL_SECONDS:
        return
    if not _lock.acquire(blocking=False):
        return
    try:
        _last_run = now
        purge_archives()
    finally:
        _lock.release()


class ArchivePurgeMiddleware:
    """Keeps the archive self-purging without needing a scheduler in development."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path.startswith("/api/"):
            try:
                purge_archives_if_due()
            except Exception:  # never let housekeeping break a request
                import logging
                logging.getLogger(__name__).exception("Archive purge failed")
        return self.get_response(request)
