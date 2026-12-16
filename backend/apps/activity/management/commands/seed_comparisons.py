"""Give synthetic sequences STR profiles and create demo comparisons (idempotent).

    python manage.py seed_comparisons

Runs automatically at the end of seed_demo and seed_cases. Profiles are simulated down
each family's pedigree (apps/sequences/str_seed.py) so relatives genuinely share alleles.
About half of the cases with two or more samples get a comparison of the subject against
a relative, using the hypothesis that fits the relationship.
"""
import random

from django.core.management.base import BaseCommand

from apps.cases.models import Case
from apps.comparisons.models import Comparison
from apps.comparisons.views import run_comparison
from apps.sequences.models import Sequence
from apps.sequences.str_seed import _role, seed_str_profiles

HYPOTHESIS_FOR_ROLE = {"mother": "parent_child", "father": "parent_child", "sibling": "full_sibling",
                       "paternal uncle/aunt": "other_kinship"}
FIXED = [  # seed_demo pairs: (case, left first/last, right first/last, hypothesis)
    ("100203", ("James", "Smith Sr."), ("James", "Smith Jr."), "parent_child"),
    ("10366", ("James", "Carter"), ("Gordon", "Carter"), "exploratory"),
]


def create(left, right, hypothesis, case):
    if Comparison.objects.filter(left=left, right=right).exists() or \
            Comparison.objects.filter(left=right, right=left).exists():
        return False
    obj = Comparison.objects.create(left=left, right=right, hypothesis=hypothesis, case=case,
                                    created_by=left.created_by,
                                    name=f"{left.subject_display} vs {right.subject_display}"[:200])
    run_comparison(obj)
    return True


class Command(BaseCommand):
    help = "Seed synthetic STR profiles and demo comparisons (idempotent)."

    def handle(self, *args, **opts):
        n_prof = seed_str_profiles()
        made = 0
        for num, a, b, hyp in FIXED:
            case = Case.objects.filter(case_number=num).first()
            if not case:
                continue
            left = Sequence.objects.filter(case=case, subject_first_name=a[0], subject_last_name=a[1]).first()
            right = Sequence.objects.filter(case=case, subject_first_name=b[0], subject_last_name=b[1]).first()
            if left and right:
                made += create(left, right, hyp, case)
        rnd = random.Random("genethread-comparisons-v1")
        for case in Case.objects.filter(is_synthetic=True).order_by("case_number"):
            seqs = list(Sequence.objects.filter(case=case, is_synthetic=True).order_by("collection_date", "number"))
            roles = {s.pk: _role(s) for s in seqs}
            subject = next((s for s in seqs if roles[s.pk] == "subject"), None)
            relatives = [s for s in seqs if roles[s.pk] in HYPOTHESIS_FOR_ROLE]
            if not subject or not relatives or rnd.random() >= 0.5:
                continue
            rel = rnd.choice(relatives)
            made += create(subject, rel, HYPOTHESIS_FOR_ROLE[roles[rel.pk]], case)
        self.stdout.write(self.style.SUCCESS(f"STR profiles added: {n_prof}. Comparisons created: {made}."))
