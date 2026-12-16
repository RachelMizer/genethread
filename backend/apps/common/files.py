import hashlib
import mimetypes
import os

from django.http import FileResponse, Http404


def sha256_of_fileobj(f, chunk=8 * 1024 * 1024):
    h = hashlib.sha256()
    size = 0
    if hasattr(f, "seek"):
        f.seek(0)
    for block in iter(lambda: f.read(chunk), b""):
        h.update(block)
        size += len(block)
    if hasattr(f, "seek"):
        f.seek(0)
    return h.hexdigest(), size


def sha256_of_path(path, chunk=16 * 1024 * 1024):
    with open(path, "rb") as f:
        return sha256_of_fileobj(f, chunk)


def stream_file(path, filename, inline=True, content_type=None):
    if not path or not os.path.exists(path):
        raise Http404("File not available.")
    ctype = content_type or mimetypes.guess_type(filename)[0] or "application/octet-stream"
    resp = FileResponse(open(path, "rb"), content_type=ctype, as_attachment=not inline, filename=filename)
    resp["X-Content-Type-Options"] = "nosniff"
    resp["Cache-Control"] = "private, no-store"
    return resp


def safe_name(name):
    base = os.path.basename(name or "upload")
    keep = "".join(c if (c.isalnum() or c in "._- ") else "_" for c in base).strip()
    return keep[:180] or "upload"
