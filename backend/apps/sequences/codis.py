"""CODIS Specimen IDs.

Format:  <collection date YYYYMMDD>[<initials>[n]]-C<case number>

* One sample in the case:             20200218-C103452
* More than one sample in the case:   the subject's first + last initial are added
                                      after the date: 20200218JB-C103452
* Initials already used in the case:  a number is added, starting at 2:
                                      20200218JB2-C103452 (e.g. John Barringer Jr.)

IDs are derived from the case's samples, so they are recomputed for the whole case
whenever a sample is added, removed, moved to another case, renamed or re-dated.
Samples are numbered in collection order (then upload order). A sample with no case
or no collection date has no specimen ID.
"""
from collections import Counter


def initials(first, last):
    pick = lambda s: next((c for c in (s or "") if c.isalpha()), "")
    return (pick(first) + pick(last)).upper() or "X"


def compute_specimen_ids(samples, case_number):
    """samples: ordered iterable of objects with collection_date/subject names. Returns list of ids."""
    samples = list(samples)
    multi = len(samples) > 1
    seen = Counter()
    out = []
    for s in samples:
        if not s.collection_date or not case_number:
            out.append("")
            continue
        tag = ""
        if multi:
            ini = initials(s.subject_first_name, s.subject_last_name)
            seen[ini] += 1
            tag = ini if seen[ini] == 1 else f"{ini}{seen[ini]}"
        out.append(f"{s.collection_date:%Y%m%d}{tag}-C{case_number}")
    return out


def assign_specimen_ids(case_id):
    """Recompute and store the CODIS Specimen ID of every sample in a case."""
    from apps.cases.models import Case
    from .models import Sequence

    if not case_id:
        return
    case = Case.objects.filter(pk=case_id).first()
    if case is None:
        return
    samples = list(Sequence.objects.filter(case_id=case_id).order_by("collection_date", "created_at", "number"))
    for s, new in zip(samples, compute_specimen_ids(samples, case.case_number)):
        if s.codis_specimen_id != new:
            Sequence.objects.filter(pk=s.pk).update(codis_specimen_id=new)
            s.codis_specimen_id = new
