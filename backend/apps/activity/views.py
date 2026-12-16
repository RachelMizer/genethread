from django.db.models import Max, Q
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsManager
from .audit import audit, verify_chain
from .models import AccessEvent, AuditEvent

KINDS = ["case", "sequence", "tree", "note", "spread", "comparison"]


def _models():
    from apps.cases.models import Case
    from apps.comparisons.models import Comparison
    from apps.notes.models import Note
    from apps.sequences.models import Sequence
    from apps.spreads.models import Spread
    from apps.trees.models import Tree

    return {"case": Case, "sequence": Sequence, "tree": Tree, "note": Note, "spread": Spread,
            "comparison": Comparison}


def describe(kind, obj):
    """Uniform tile/search-result description of any record."""
    if kind == "case":
        return {"label": f"Case No. {obj.case_number}", "title": obj.subject_display or obj.title,
                "subtitle": obj.title if obj.subject_display != obj.title else ""}
    if kind == "sequence":
        return {"label": f"Sequence No. {obj.number}", "title": obj.subject_display,
                "subtitle": obj.get_format_display()}
    if kind == "tree":
        return {"label": f"Tree No. {obj.number}", "title": obj.name, "subtitle": ""}
    if kind == "note":
        return {"label": "Note", "title": obj.title,
                "subtitle": f"Case {obj.case.case_number}" if obj.case_id else ""}
    if kind == "spread":
        return {"label": f"Spread No. {obj.number}", "title": obj.name, "subtitle": ""}
    if kind == "comparison":
        return {"label": f"Comparison No. {obj.number}", "title": obj.name,
                "subtitle": obj.get_hypothesis_display()}
    return {"label": kind, "title": str(obj), "subtitle": ""}


class RecentView(APIView):
    """Last N distinct records the user opened, optionally of one kind."""

    def get(self, request):
        kind = request.query_params.get("kind")
        limit = min(int(request.query_params.get("limit", 8)), 50)
        qs = AccessEvent.objects.filter(user=request.user)
        if kind:
            if kind not in KINDS:
                raise serializers.ValidationError({"kind": "Unknown kind."})
            qs = qs.filter(kind=kind)
        rows = (qs.values("kind", "object_id").annotate(last=Max("accessed_at"))
                .order_by("-last")[: limit * 3])
        models = _models()
        out = []
        for r in rows:
            qs = models[r["kind"]].objects.filter(pk=r["object_id"])
            if r["kind"] == "note":
                qs = qs.filter(archived_at__isnull=True)
            obj = qs.first()
            if obj is None:
                continue
            out.append({"kind": r["kind"], "id": str(obj.pk), "accessed_at": r["last"],
                        **describe(r["kind"], obj)})
            if len(out) >= limit:
                break
        return Response(out)


class SearchView(APIView):
    """Full database search: case number, sequence ID, tree ID, spread ID, names, notes."""

    def get(self, request):
        q = (request.query_params.get("q") or "").strip()
        if not q:
            return Response({"query": q, "results": []})
        num = int(q) if q.isdigit() else None
        m = _models()
        name_q = lambda prefix: Q(**{f"{prefix}last_name__icontains": q}) | Q(**{f"{prefix}first_name__icontains": q})
        parts = q.replace(",", " ").split()
        queries = {
            "case": Q(case_number__icontains=q) | Q(title__icontains=q) | name_q("subject_"),
            "sequence": Q(title__icontains=q) | name_q("subject_") | Q(codis_specimen_id__icontains=q)
                        | Q(case__case_number__icontains=q),
            "tree": Q(name__icontains=q) | name_q("members__") | Q(case__case_number__icontains=q),
            "spread": Q(name__icontains=q) | Q(case__case_number__icontains=q),
            "note": Q(title__icontains=q) | Q(content_md__icontains=q) | Q(case__case_number__icontains=q),
            "comparison": Q(name__icontains=q) | Q(case__case_number__icontains=q)
                          | name_q("left__subject_") | name_q("right__subject_"),
        }
        if len(parts) == 2:  # "Smith James" / "James Smith"
            a, b = parts
            for kind, prefix in (("case", "subject_"), ("sequence", "subject_"), ("tree", "members__")):
                queries[kind] |= (Q(**{f"{prefix}last_name__icontains": a, f"{prefix}first_name__icontains": b})
                                  | Q(**{f"{prefix}last_name__icontains": b, f"{prefix}first_name__icontains": a}))
        if num is not None:
            for kind in ("sequence", "tree", "spread", "note", "comparison"):
                queries[kind] |= Q(number=num)
        results = []
        queries["note"] &= Q(archived_at__isnull=True)
        for kind, cond in queries.items():
            for obj in m[kind].objects.filter(cond).distinct()[:25]:
                results.append({"kind": kind, "id": str(obj.pk), **describe(kind, obj),
                                "updated_at": getattr(obj, "updated_at", None)})
        audit(request.user, "search", "database", "", {"query": q[:100], "hits": len(results)})
        return Response({"query": q, "results": results})


class AuditListView(APIView):
    permission_classes = [IsManager]

    def get(self, request):
        limit = min(int(request.query_params.get("limit", 100)), 500)
        events = AuditEvent.objects.all()[:limit]
        ok, bad = verify_chain()
        return Response({
            "chain_intact": ok, "broken_at": bad,
            "events": [{"id": e.id, "timestamp": e.timestamp, "actor": e.actor_username,
                        "action": e.action, "resource_type": e.resource_type,
                        "resource_id": e.resource_id, "detail": e.detail} for e in events],
        })
