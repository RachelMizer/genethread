"""Synthetic STR profiles for SYNTHETIC demo sequences, consistent with their families.

Genotypes are simulated down a pedigree: founders draw two alleles from the synthetic
weights in str_markers.ALLELES; a child inherits one allele from each biological parent.
The pedigree comes from the case's family tree (members linked to sequences) or, for
cases without a tree, from the relative role recorded in the sequence details
("Reference sample from a relative (mother)").

Whether a tree link is treated as biologically TRUE depends on its evidence state, so the
demo shows realistic outcomes: documented / genetic -> true; hypothesized -> true 60% of
the time; unknown -> 50%; disputed -> false. Bone and tooth samples randomly lose 0-3
loci (degraded DNA), which the comparison reports as missing, not as mismatches.

Never applied to real (non-synthetic) sequences or the HG002 reference sample.
"""
import random

from .str_markers import ALLELES, AUTOSOMAL

SEED = "genethread-str-v1"
TRUTH = {"documented": 1.0, "genetic": 1.0, "hypothesized": 0.6, "unknown": 0.5, "disputed": 0.0}


class Pedigree:
    def __init__(self, rnd):
        self.rnd = rnd
        self.parents = {}  # node -> [parent nodes]
        self.sex = {}
        self.geno = {}
        self._virtual = 0

    def node(self, key, sex="unknown"):
        self.parents.setdefault(key, [])
        if sex != "unknown" or key not in self.sex:
            self.sex[key] = sex
        return key

    def virtual(self, sex="unknown"):
        self._virtual += 1
        return self.node(("virtual", self._virtual), sex)

    def add_parent(self, child, parent):
        if parent not in self.parents[child] and len(self.parents[child]) < 2 and parent != child:
            self.parents[child].append(parent)

    def founder(self):
        g = {}
        for locus in AUTOSOMAL:
            vals, w = zip(*ALLELES[locus])
            g[locus] = [self.rnd.choices(vals, w)[0], self.rnd.choices(vals, w)[0]]
        return g

    def genotype(self, key, depth=0):
        if key in self.geno:
            return self.geno[key]
        pars = self.parents.get(key, []) if depth < 12 else []
        base = self.founder()
        if pars:
            pg = [self.genotype(p, depth + 1) for p in pars]
            for locus in AUTOSOMAL:
                inherited = [self.rnd.choice(g[locus]) for g in pg]
                while len(inherited) < 2:
                    inherited.append(base[locus][len(inherited)])
                base[locus] = inherited
        self.geno[key] = base
        return base

    def profile(self, key, dna_type=""):
        g = self.genotype(key)
        prof = {locus: sorted(g[locus], key=float) for locus in AUTOSOMAL}
        sex = self.sex.get(key, "unknown")
        if sex == "unknown":
            sex = self.rnd.choice(["male", "female"])
        prof["AMEL"] = ["X", "Y"] if sex == "male" else ["X", "X"]
        if dna_type in ("Bone", "Tooth"):
            for locus in self.rnd.sample(AUTOSOMAL, self.rnd.randint(0, 3)):
                prof.pop(locus, None)
        return prof


def _from_tree(ped, rnd, trees):
    """Add tree members and biologically-true links. Returns {sequence_id: node}."""
    linked = {}
    for tree in trees:
        members = {m.pk: m for m in tree.members.all()}
        for m in members.values():
            ped.node(("m", m.pk), m.sex)
            if m.sequence_id:
                linked.setdefault(m.sequence_id, ("m", m.pk))
        rels = list(tree.relationships.all())
        true = lambda r: rnd.random() < TRUTH.get(r.evidence_state, 0.5)
        for r in rels:
            if r.relationship_type == "parent" and true(r):
                ped.add_parent(("m", r.target_id), ("m", r.source_id))
        for r in rels:  # siblings / aunts-uncles via shared (possibly virtual) parents
            a, b = ("m", r.source_id), ("m", r.target_id)
            if r.relationship_type in ("sibling", "half_sibling") and true(r):
                pa, pb = ped.parents[a], ped.parents[b]  # live lists
                need = 2 if r.relationship_type == "sibling" else 1
                shared = [p for p in pa if p in pb]
                for p in [p for p in pa if p not in pb] + [p for p in pb if p not in pa]:
                    if len(shared) >= need:
                        break
                    if p in pa and len(pb) < 2:
                        ped.add_parent(b, p)
                        shared.append(p)
                    elif p in pb and len(pa) < 2:
                        ped.add_parent(a, p)
                        shared.append(p)
                while len(shared) < need and len(pa) < 2 and len(pb) < 2:
                    v = ped.virtual()
                    ped.add_parent(a, v)
                    ped.add_parent(b, v)
                    shared.append(v)
            elif r.relationship_type == "aunt_uncle" and true(r):
                kid_parents = ped.parents[b]
                if kid_parents:
                    par = kid_parents[0]
                    if not ped.parents[par]:
                        ped.add_parent(par, ped.virtual("male"))
                        ped.add_parent(par, ped.virtual("female"))
                    for gp in ped.parents[par]:
                        ped.add_parent(a, gp)
    return linked


ROLES = ("mother", "father", "sibling", "paternal uncle/aunt")


def _role(seq):
    d = (seq.details or "").lower()
    if d.startswith("evidence / subject sample"):
        return "subject"
    for r in ROLES:
        if f"relative ({r})" in d:
            return r
    return None


def _from_roles(ped, seqs):
    gf, gm = ped.node("gf", "male"), ped.node("gm", "female")
    father, mother = ped.node("father", "male"), ped.node("mother", "female")
    ped.add_parent(father, gf)
    ped.add_parent(father, gm)
    linked = {}
    for s in seqs:
        role = _role(s)
        if role is None:
            continue
        if role in ("mother", "father"):
            linked[s.pk] = role
        else:
            n = ped.node(("s", s.pk))
            if role == "paternal uncle/aunt":
                ped.add_parent(n, gf)
                ped.add_parent(n, gm)
            else:  # subject / sibling: child of both parents
                ped.add_parent(n, father)
                ped.add_parent(n, mother)
            linked[s.pk] = n
    return linked


def _sex_hint(first):
    from apps.activity.management.commands.seed_cases import FIRST_F, FIRST_M

    female = set(FIRST_F) | {"Jane", "Amy", "Kim", "Amanda", "Lucy", "Linda"}
    male = set(FIRST_M) | {"John", "James", "Gordon", "Joshua", "Robert"}
    return "female" if first in female else "male" if first in male else "unknown"


def seed_str_profiles(only_missing=True):
    """Give synthetic sequences pedigree-consistent STR profiles. Returns count updated."""
    from django.utils import timezone

    from apps.cases.models import Case
    from apps.trees.models import Tree
    from .models import Sequence

    updated = 0
    for case in Case.objects.all().order_by("case_number"):
        seqs = list(Sequence.objects.filter(case=case, is_synthetic=True, is_reference_sample=False)
                    .order_by("collection_date", "number"))
        if not seqs or (only_missing and all(s.str_profile for s in seqs)):
            continue
        rnd = random.Random(f"{SEED}-{case.case_number}")
        ped = Pedigree(rnd)
        trees = list(Tree.objects.filter(case=case).prefetch_related("members", "relationships"))
        linked = _from_tree(ped, rnd, trees)
        unlinked = [s for s in seqs if s.pk not in linked]
        if unlinked:
            linked.update({k: v for k, v in _from_roles(ped, unlinked).items() if k not in linked})
        for s in seqs:
            if only_missing and s.str_profile:
                continue
            key = linked.get(s.pk) or ped.node(("s", s.pk))
            if ped.sex.get(key, "unknown") == "unknown":
                ped.sex[key] = _sex_hint(s.subject_first_name)
            prof = ped.profile(key, s.dna_type)
            Sequence.objects.filter(pk=s.pk).update(
                str_profile=prof, str_profile_source="Synthetic demo profile (simulated)",
                str_profile_updated_at=timezone.now())
            updated += 1
    return updated
