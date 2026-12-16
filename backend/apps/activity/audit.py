import hashlib
import json

from django.db import transaction
from django.utils import timezone


def _digest(prev_hash, payload):
    raw = prev_hash + json.dumps(payload, sort_keys=True, default=str)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def event_payload(ev):
    return {
        "event_id": str(ev.event_id),
        "timestamp": ev.timestamp.isoformat(),
        "actor": ev.actor_username,
        "action": ev.action,
        "resource_type": ev.resource_type,
        "resource_id": ev.resource_id,
        "detail": ev.detail,
    }


def audit(user, action, resource_type, resource_id="", detail=None):
    """Append an audit event. Never put raw sequence data or secrets in `detail`."""
    from .models import AuditEvent

    with transaction.atomic():
        last = AuditEvent.objects.select_for_update().order_by("-id").first()
        prev_hash = last.hash if last else ""
        ev = AuditEvent(
            actor=user if (user is not None and user.is_authenticated) else None,
            actor_username=(user.username if (user is not None and user.is_authenticated) else ""),
            action=action,
            resource_type=resource_type,
            resource_id=str(resource_id or ""),
            detail=detail or {},
        )
        ev.timestamp = timezone.now()
        ev.hash = _digest(prev_hash, event_payload(ev))
        ev.prev_hash = prev_hash
        ev.save()
    return ev


def verify_chain():
    from .models import AuditEvent

    prev = ""
    for ev in AuditEvent.objects.order_by("id").iterator():
        if ev.prev_hash != prev or ev.hash != _digest(prev, event_payload(ev)):
            return False, ev.id
        prev = ev.hash
    return True, None


def record_access(user, kind, obj):
    from .models import AccessEvent

    AccessEvent.objects.create(user=user, kind=kind, object_id=obj.pk)
    audit(user, f"{kind}.view", kind, obj.pk)
