"""Generate a larger set of clearly-labeled SYNTHETIC cases for development and demos.

    python manage.py seed_cases            # 50 cases (default)
    python manage.py seed_cases --cases 80

Deterministic (fixed random seed) and idempotent: re-running skips cases that already
exist, so it is safe to run again or after seed_demo. Each case gets a synthetic PDF and
1-6 synthetic sequences; about 60% get a family tree, about 70% get notes (1-3) and about
30% get a spread. All people, agencies and DNA are fictional; sequences are random bases,
not human DNA. Unidentified subjects are recorded as John Doe / Jane Doe, never "Unknown".
CODIS Specimen IDs are assigned automatically (apps/sequences/codis.py).
"""
import io
import random
from datetime import date, timedelta

from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.accounts.models import User
from apps.cases.models import Case
from apps.common.files import sha256_of_fileobj
from apps.notes.models import Note
from apps.sequences.models import Sequence
from apps.sequences.tasks import index_sequence
from apps.spreads.models import Spread
from apps.trees.models import Tree, TreeMember, TreeRelationship

from .seed_demo import synthetic_case_pdf, synthetic_fasta

SEED = 20261216
TODAY = date(2026, 12, 16)

LAST = ["Abernathy", "Alvarez", "Bancroft", "Bellamy", "Calloway", "Castellano", "Delacroix", "Draper",
        "Ellsworth", "Esposito", "Fairbanks", "Ferreira", "Galloway", "Greer", "Hadley", "Holloway",
        "Ingram", "Iverson", "Jablonski", "Kowalczyk", "Langford", "Lindqvist", "Marlowe", "Mendoza",
        "Nakamura", "Novak", "Okafor", "Ostrowski", "Pemberton", "Quintero", "Ramsey", "Rinaldi",
        "Sandoval", "Sorensen", "Thackeray", "Toledo", "Underwood", "Valdez", "Whitfield", "Winslow",
        "Yarborough", "Zielinski", "Ashcroft", "Brennan", "Coughlin", "Dunleavy", "Everhart", "Fontaine",
        "Gutierrez", "Halvorsen"]
FIRST_F = ["Abigail", "Beatrice", "Carmen", "Delia", "Elena", "Fiona", "Grace", "Hazel", "Imogen",
           "Josephine", "Katrina", "Lorraine", "Maya", "Nadia", "Olive", "Priya", "Rosa", "Sylvia",
           "Teresa", "Vivian", "Wren", "Yolanda"]
FIRST_M = ["Aaron", "Benedict", "Calvin", "Dominic", "Elliot", "Felix", "Gideon", "Hector", "Isaac",
           "Jonah", "Kenneth", "Leonard", "Marcus", "Nolan", "Oscar", "Patrick", "Quentin", "Raymond",
           "Silas", "Theodore", "Victor", "Walter"]
AGENCIES = ["Demo County Sheriff's Office", "Lakeview Police Department", "Harbor City Police Department",
            "Pine Ridge County Coroner", "Riverbend State Investigations Bureau", "Northfield Police Department",
            "Cedar Valley Medical Examiner"]
JURISDICTIONS = ["Demo County", "Lakeview", "Harbor City", "Pine Ridge County", "Riverbend", "Northfield",
                 "Cedar Valley"]
CASE_TYPES = [
    ("Homicide", "{last} Investigation"),
    ("Missing person", "{last} Missing Person Inquiry"),
    ("Unidentified remains", "{last} Remains"),
    ("Cold case review", "{last} Cold Case"),
    ("Kinship determination", "{last} Kinship Review"),
    ("Sexual assault", "{last} Assault Case"),
    ("Disaster victim identification", "{last} Victim Identification"),
]
STATUSES = ["open", "active", "active", "review", "closed"]
DNA_TYPES = ["Blood", "Saliva", "Buccal swab", "Bone", "Tooth", "Hair (root)", "Epithelial", "Tissue"]
BLOOD = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-", ""]


def rand_date(rnd, start, end):
    return start + timedelta(days=rnd.randint(0, max(0, (end - start).days)))


class Command(BaseCommand):
    help = "Add N synthetic cases with sequences, and some trees, notes and spreads (idempotent)."

    def add_arguments(self, parser):
        parser.add_argument("--cases", type=int, default=50)

    def handle(self, *args, **opts):
        rnd = random.Random(SEED)
        users = [User.objects.get(username="rachel"), User.objects.get(username="analyst")]
        existing = set(Case.objects.values_list("case_number", flat=True))
        numbers = []
        while len(numbers) < opts["cases"]:
            n = str(rnd.randint(110000, 199999))
            if n not in numbers:
                numbers.append(n)

        counts = dict(cases=0, sequences=0, trees=0, notes=0, spreads=0, skipped=0)
        last_names = LAST[:]
        rnd.shuffle(last_names)
        for i, num in enumerate(numbers):
            # A per-case RNG keeps every case identical between runs even if some are skipped.
            crnd = random.Random(f"{SEED}-{num}")
            if num in existing:
                counts["skipped"] += 1
                continue
            with transaction.atomic():
                self.make_case(crnd, num, last_names[i % len(last_names)], users, counts)
            self.stdout.write(f"  Case {num} done ({i + 1}/{len(numbers)})")
        from django.core.management import call_command
        call_command("seed_comparisons", stdout=self.stdout)
        self.stdout.write(self.style.SUCCESS(
            "Created {cases} cases, {sequences} sequences, {trees} trees, {notes} notes, {spreads} spreads"
            " ({skipped} already existed).".format(**counts)))

    # ------------------------------------------------------------------ one case
    def make_case(self, rnd, num, family, users, counts):
        owner = rnd.choice(users)
        ctype, title_fmt = rnd.choice(CASE_TYPES)
        unidentified = ctype in ("Unidentified remains", "Disaster victim identification")
        subj_sex = rnd.choice(["female", "male"])
        if unidentified:  # unidentified remains are recorded as John / Jane Doe
            subj_first, subj_last = ("Jane" if subj_sex == "female" else "John"), "Doe"
        else:
            subj_first, subj_last = rnd.choice(FIRST_F if subj_sex == "female" else FIRST_M), family
        a = rnd.randrange(len(AGENCIES))
        case = Case(case_number=num, title=title_fmt.format(last=family), subject_last_name=subj_last,
                    subject_first_name=subj_first, case_type=ctype, status=rnd.choice(STATUSES),
                    agency=f"{AGENCIES[a]} (fictional)", jurisdiction=JURISDICTIONS[a],
                    legal_basis="Synthetic demo: no legal authority", is_synthetic=True, created_by=owner,
                    description=f"Synthetic demonstration case ({ctype.lower()}). Not real.")
        pdf = synthetic_case_pdf(num, case.title, f"{subj_first} {subj_last}")
        case.file_sha256, case.file_size = sha256_of_fileobj(io.BytesIO(pdf))
        case.original_filename = f"case_{num}.pdf"
        case.file.save(case.original_filename, ContentFile(pdf), save=False)
        case.save()
        counts["cases"] += 1

        # People: the subject plus relatives who may give reference samples.
        people = self.make_people(rnd, family, subj_first, subj_last, subj_sex, unidentified)

        # Sequences: 1-6, the subject first (evidence/remains), then relatives' references.
        n_seq = rnd.choices([1, 2, 3, 4, 5, 6], weights=[3, 5, 5, 4, 2, 1])[0]
        sampled = [people[0]] + rnd.sample(people[1:], min(n_seq - 1, len(people) - 1))
        seqs = []
        opened = rand_date(rnd, date(2018, 1, 1), date(2026, 9, 30))
        for p in sampled:
            coll = rand_date(rnd, opened, min(opened + timedelta(days=400), TODAY - timedelta(days=5)))
            recv = rand_date(rnd, coll, min(coll + timedelta(days=60), TODAY))
            subject = p is people[0]
            dtype = (rnd.choice(["Bone", "Tooth", "Tissue"]) if subject and unidentified
                     else rnd.choice(["Blood", "Epithelial", "Hair (root)", "Tissue"]) if subject
                     else rnd.choice(["Saliva", "Buccal swab", "Blood"]))
            rnd.randint(1000, 9999)  # (draw kept so generated data stays identical between versions)
            seq = Sequence(subject_first_name=p["first"], subject_last_name=p["last"], case=case,
                           blood_type="" if dtype in ("Bone", "Tooth") else rnd.choice(BLOOD),
                           dna_type=dtype, collection_date=coll, received_date=recv, format="fasta",
                           reference_build="synthetic", is_synthetic=True, created_by=owner,
                           details=("Evidence / subject sample. " if subject else
                                    f"Reference sample from a relative ({p['role']}). ")
                           + "Synthetic demonstration sequence generated at random. It is not human DNA "
                             "and must never be treated as forensic evidence.")
            size = rnd.choice([30_000, 40_000, 50_000])
            data = synthetic_fasta(rnd.randint(1, 10**9), contigs=(("chrS1", size), ("chrS2", size // 2)))
            seq.original_filename = f"case_{num}_{p['last'].lower()}_{p['first'].lower()}_synthetic.fasta"
            seq.file_size = len(data)
            seq.file.save(seq.original_filename, ContentFile(data), save=False)
            seq.save()
            index_sequence.run(str(seq.pk))
            p["seq"] = seq
            seqs.append(seq)
        counts["sequences"] += len(seqs)

        tree = None
        if rnd.random() < 0.6:
            tree = self.make_tree(rnd, case, family, people, owner)
            counts["trees"] += 1

        notes = []
        if rnd.random() < 0.7:
            for k in range(rnd.choices([1, 2, 3], weights=[6, 3, 1])[0]):
                notes.append(self.make_note(rnd, k, case, seqs, tree, people, rnd.choice(users)))
            counts["notes"] += len(notes)

        if rnd.random() < 0.3:
            tabs = [{"type": "sequence", "ref": str(s.pk), "title": f"SEQ {s.number}"} for s in seqs[:3]]
            tabs.append({"type": "case", "ref": str(case.pk), "title": f"CASE {num}"})
            tabs += [{"type": "note", "ref": str(n.pk), "title": n.title.upper()} for n in notes[:2]]
            if tree:
                tabs.append({"type": "tree", "ref": str(tree.pk), "title": f"TREE {tree.number}"})
            for j, t in enumerate(tabs, 1):
                t["id"] = f"s{j}"
            Spread.objects.create(name=case.title, case=case, created_by=owner,
                                  state={"tabs": tabs, "active": "s1"})
            counts["spreads"] += 1

    # ------------------------------------------------------------------ helpers
    def make_people(self, rnd, family, subj_first, subj_last, subj_sex, unidentified):
        """Subject plus 2-6 relatives, each with a generation (0 = parents, 1 = subject's)."""
        if unidentified:
            rnd.random()  # (draw kept so generated data stays identical between versions)
        subject = dict(first=subj_first, last=subj_last, sex=subj_sex, role="subject", gen=1, doe=unidentified)
        people = [subject]
        father = dict(first=rnd.choice(FIRST_M), last=family, sex="male", role="father", gen=0)
        mother = dict(first=rnd.choice(FIRST_F), last=rnd.choice(LAST), sex="female", role="mother", gen=0)
        if rnd.random() < .85:
            people.append(mother)
        if rnd.random() < .7:
            people.append(father)
        for _ in range(rnd.randint(0, 3)):
            sex = rnd.choice(["female", "male"])
            people.append(dict(first=rnd.choice(FIRST_F if sex == "female" else FIRST_M), last=family,
                               sex=sex, role="sibling", gen=1))
        if rnd.random() < .35:
            sex = rnd.choice(["female", "male"])
            people.append(dict(first=rnd.choice(FIRST_F if sex == "female" else FIRST_M), last=family,
                               sex=sex, role="paternal uncle/aunt", gen=0))
        if len(people) == 1:
            people.append(mother)
        return people

    def make_tree(self, rnd, case, family, people, owner):
        tree = Tree.objects.create(name=f"{family} Family Tree", case=case, is_synthetic=True,
                                   created_by=owner, description="Synthetic demonstration tree.")
        rows = {0: [p for p in people if p["gen"] == 0], 1: [p for p in people if p["gen"] == 1]}
        for gen, row in rows.items():
            for col, p in enumerate(row):
                born = (rand_date(rnd, date(1940, 1, 1), date(1970, 12, 31)) if gen == 0
                        else rand_date(rnd, date(1972, 1, 1), date(2005, 12, 31)))
                deceased = p["role"] == "subject" and case.case_type in (
                    "Homicide", "Unidentified remains", "Disaster victim identification")
                p["member"] = TreeMember.objects.create(
                    tree=tree, first_name=p["first"], last_name=p["last"],
                    sex=p["sex"], birth_date=None if p.get("doe") else born,
                    vital_status="deceased" if deceased else rnd.choice(["living", "living", "unknown"]),
                    marital_status=rnd.choice(["married", "single", "divorced", "widowed", "unknown"]),
                    pos_x=60 + col * 380, pos_y=40 + gen * 340, sequence=p.get("seq"),
                    notes="Case subject" if p["role"] == "subject" else "")

        def rel(src, tgt, kind, ev):
            TreeRelationship.objects.create(tree=tree, source=src["member"], target=tgt["member"],
                                            relationship_type=kind, evidence_state=ev)

        def ev_for(a, b):
            if a.get("seq") and b.get("seq"):
                return rnd.choice(["genetic", "genetic", "disputed"])
            return rnd.choice(["documented", "documented", "hypothesized", "unknown"])

        parents = [p for p in rows[0] if p["role"] in ("mother", "father")]
        if len(parents) == 2:
            rel(parents[0], parents[1], rnd.choice(["spouse", "spouse", "ex_spouse", "partner"]), "documented")
        children = rows[1]
        for par in parents:
            for ch in children:
                rel(par, ch, "parent", "hypothesized" if ch.get("doe") else ev_for(par, ch))
        subj = people[0]
        for sib in children[1:]:
            rel(subj, sib, rnd.choice(["sibling", "sibling", "half_sibling"]),
                "hypothesized" if subj.get("doe") else ev_for(subj, sib))
        for unc in (p for p in rows[0] if p["role"] == "paternal uncle/aunt"):
            rel(unc, subj, "aunt_uncle", ev_for(unc, subj))
            if any(p["role"] == "father" for p in parents):
                rel(unc, next(p for p in parents if p["role"] == "father"), "sibling", "documented")
        return tree

    def make_note(self, rnd, k, case, seqs, tree, people, author):
        title = [f"Case {case.case_number} Notes", f"Case {case.case_number} Lab Review",
                 f"Case {case.case_number} Follow-up"][k]
        lines = [f"# {title}", "", "## Evidence received"]
        for s in seqs:
            lines.append(f"- SEQ {s.number}: {s.dna_type.lower()} sample, {s.subject_first_name} "
                         f"{s.subject_last_name} (received {s.received_date:%m/%d/%Y})")
        lines += ["", "## Status"]
        lines.append(rnd.choice([
            "Awaiting additional reference samples from the family.",
            "Comparison complete; results pending second-person review.",
            "Chain of custody verified for all items.",
            "Agency requested an update by end of month.",
            "Low-quality extract on one item; re-extraction requested.",
        ]))
        if tree:
            lines += ["", "## Tree", f"Tree {tree.number} holds the working family structure. Links without "
                      "genetic support remain **hypothesized** until reviewed."]
        lines += ["", "## Next steps"]
        steps = ["Request a buccal swab from a second-degree relative", "Re-run comparison with updated panel",
                 "Confirm dates of birth with vital records", "Schedule peer review", "Prepare summary report",
                 "Contact the submitting agency"]
        for j, s in enumerate(rnd.sample(steps, 3), 1):
            lines.append(f"{j}. {s}")
        lines += ["", "> Synthetic demonstration note: all names are fictional."]
        return Note.objects.create(title=title, case=case, created_by=author, content_md="\n".join(lines) + "\n")
