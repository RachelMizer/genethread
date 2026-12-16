import os
import time

from celery import shared_task

from apps.activity.audit import audit
from apps.common.files import sha256_of_path
from .fasta import FastaFormatError, build_index, write_fai


@shared_task
def index_sequence(sequence_id):
    """Validate + index a stored FASTA and record its checksum. Runs off the web request."""
    from .models import Sequence

    seq = Sequence.objects.get(pk=sequence_id)
    path = seq.data_path
    try:
        if seq.format != "fasta" or seq.compressed:
            if not seq.sha256 and path and os.path.exists(path):
                seq.sha256, _ = sha256_of_path(path)
            seq.index_status = "n/a"
            seq.save(update_fields=["index_status", "sha256", "updated_at"])
            return
        Sequence.objects.filter(pk=seq.pk).update(index_status="running", index_progress=0, index_error="")
        total = os.path.getsize(path)
        last = [0.0]

        def progress(done):
            now = time.monotonic()
            if now - last[0] > 2:
                last[0] = now
                Sequence.objects.filter(pk=seq.pk).update(index_progress=round(done / total, 4))

        entries, digest, size = build_index(path, progress)
        os.makedirs(os.path.dirname(seq.fai_path), exist_ok=True)
        write_fai(entries, seq.fai_path)
        if seq.sha256 and seq.sha256 != digest:
            raise FastaFormatError("Checksum changed since upload: file integrity failure.")
        Sequence.objects.filter(pk=seq.pk).update(
            index_status="ready", index_progress=1, sha256=digest, file_size=size,
            contigs=[{"name": e.name, "length": e.length} for e in entries],
            total_bases=sum(e.length for e in entries),
        )
        audit(None, "sequence.indexed", "sequence", seq.pk, {"contigs": len(entries), "sha256": digest})
    except Exception as exc:  # report a non-sensitive message
        Sequence.objects.filter(pk=seq.pk).update(index_status="failed", index_error=str(exc)[:500])
        audit(None, "sequence.index_failed", "sequence", seq.pk, {"error": str(exc)[:200]})
