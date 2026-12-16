"""Create development users and clearly-labeled SYNTHETIC demo records.

The HG002 sample (a public, consented Genome in a Bottle reference genome) is registered
as a reference sample and deliberately NOT attached to any fictional case or person.
All other people, cases and sequences created here are synthetic.
"""
import io
import os
import random
from datetime import date

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas

from apps.accounts.models import User
from apps.activity.models import AccessEvent
from apps.cases.models import Case
from apps.common.files import sha256_of_fileobj
from apps.notes.models import Note
from apps.sequences.models import Sequence
from apps.sequences.tasks import index_sequence
from apps.spreads.models import Spread
from apps.trees.models import Tree, TreeMember, TreeRelationship

DEV_PASSWORD = "GeneThread!2026"

CASES = [
    ("10366", "Carter-Brooks Case", "Carter", "James", "Homicide"),
    ("100203", "Smith Inquiry", "Smith", "Kim", "Missing person"),
    ("103106", "Mullins Investigation", "Mullins", "Amy", "Homicide"),
    ("104420", "Barringer Remains", "Doe", "John", "Unidentified remains"),
]

SEQS = [
    (1030, "James", "Carter", "10366", "AB+", "Epithelial", date(1992, 10, 12), date(2026, 11, 30)),
    (1033, "Gordon", "Carter", "10366", "O+", "Blood", date(2013, 11, 20), date(2026, 11, 30)),
    (4324, "James", "Smith Sr.", "100203", "A-", "Saliva", date(2024, 6, 3), date(2026, 12, 10)),
    (4325, "James", "Smith Jr.", "100203", "A+", "Saliva", date(2024, 6, 3), date(2026, 12, 14)),
]


def synthetic_fasta(seed, contigs=(("chrS1", 60_000), ("chrS2", 40_000))):
    rnd = random.Random(seed)
    out = io.StringIO()
    for name, n in contigs:
        out.write(f">{name} synthetic_demo seed={seed}\n")
        # GC-varying random sequence with a few N gaps so the viewer has structure
        bases = []
        for i in range(n):
            if 20_000 <= i < 20_400:
                bases.append("N")
                continue
            gc = 0.35 + 0.25 * ((i // 5000) % 2)
            r = rnd.random()
            bases.append(rnd.choice("GC") if r < gc else rnd.choice("AT"))
        s = "".join(bases)
        for i in range(0, len(s), 60):
            out.write(s[i:i + 60] + "\n")
    return out.getvalue().encode("ascii")


def synthetic_case_pdf(case_number, title, subject):
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    w, h = letter
    for page in range(1, 3):
        c.setFont("Helvetica-Bold", 10)
        c.setFillColorRGB(0.6, 0.1, 0.1)
        c.drawCentredString(w / 2, h - 0.5 * inch, "SYNTHETIC DEMONSTRATION DOCUMENT · NOT A REAL CASE FILE")
        c.setFillColorRGB(0.2, 0.2, 0.2)
        c.setFont("Helvetica-Bold", 18)
        c.drawString(inch, h - 1.2 * inch, f"Case No. {case_number}: {title}")
        c.setFont("Helvetica", 11)
        lines = [
            f"Subject of interest: {subject}",
            "Submitting agency: Demo County Sheriff's Office (fictional)",
            f"Page {page} of 2",
            "",
            "Summary of submitted evidence (fictional):",
            "  • Item 1: buccal reference swab",
            "  • Item 2: epithelial transfer sample",
            "  • Item 3: chain-of-custody form (see attached log)",
            "",
            "This document exists only to demonstrate GeneThread's case viewer, zoom and",
            "report compilation. It describes no real person or event.",
        ]
        y = h - 1.7 * inch
        for ln in lines:
            c.drawString(inch, y, ln)
            y -= 16
        c.showPage()
    c.save()
    return buf.getvalue()


NOTE_MD = """# Case 10366 Notes

## Evidence received
- SEQ 1030: reference sample, subject James Carter
- SEQ 1033: comparison sample
- Case file reviewed on **12/01/2026**

## Open questions
1. Confirm chain of custody for item 2
2. Request second-person review of the tree hypotheses

## Analyst remarks
Tree 45 marks the Gordon–Amanda link as *documented* (marriage record). The sibling
relationship between Joshua and Lucy is currently **hypothesized** pending records.

> Synthetic demonstration note: all names are fictional.
"""


class Command(BaseCommand):
    help = "Create dev users and synthetic demo data (idempotent)."

    def add_arguments(self, parser):
        parser.add_argument("--skip-sample-index", action="store_true",
                            help="Register HG002 but do not index it now (indexing takes under a minute).")

    def log(self, msg):
        self.stdout.write(msg)

    def handle(self, *args, **opts):
        manager, created = User.objects.get_or_create(
            username="rachel", defaults=dict(first_name="Rachel", last_name="Mizer", role="manager"))
        if created:
            manager.set_password(DEV_PASSWORD)
            manager.save()
        analyst, created = User.objects.get_or_create(
            username="analyst", defaults=dict(first_name="Alex", last_name="Analyst", role="user"))
        if created:
            analyst.set_password(DEV_PASSWORD)
            analyst.save()
        self.log(f"Users: rachel (site manager), analyst (user) · password {DEV_PASSWORD}")

        cases = {}
        for num, title, last, first, ctype in CASES:
            case = Case.objects.filter(case_number=num).first()
            if not case:
                case = Case(case_number=num, title=title, subject_last_name=last, subject_first_name=first,
                            case_type=ctype, agency="Demo County Sheriff's Office (fictional)",
                            jurisdiction="Demo County", legal_basis="Synthetic demo: no legal authority",
                            status="active", is_synthetic=True, created_by=manager,
                            description="Synthetic demonstration case. Not real.")
                pdf = synthetic_case_pdf(num, title, f"{first} {last}")
                digest, size = sha256_of_fileobj(io.BytesIO(pdf))
                case.file_sha256, case.file_size = digest, size
                case.original_filename = f"case_{num}.pdf"
                case.file.save(case.original_filename, ContentFile(pdf), save=False)
                case.save()
            cases[num] = case
        self.log(f"Cases: {len(cases)}")

        seqs = {}
        for num, first, last, case_no, blood, dtype, coll, recv in SEQS:
            seq = Sequence.objects.filter(number=num).first()
            if not seq:
                seq = Sequence(number=num, subject_first_name=first, subject_last_name=last,
                               case=cases[case_no], blood_type=blood, dna_type=dtype,
                               collection_date=coll, received_date=recv, format="fasta",
                               reference_build="synthetic", is_synthetic=True, created_by=manager,
                               details="Synthetic demonstration sequence generated at random. It is "
                                       "not human DNA and must never be treated as forensic evidence.")
                data = synthetic_fasta(num)
                seq.original_filename = f"seq_{num}_synthetic.fasta"
                seq.file_size = len(data)
                seq.file.save(seq.original_filename, ContentFile(data), save=False)
                seq.save()
                index_sequence.run(str(seq.pk))
            seqs[num] = seq
        self.log(f"Synthetic sequences: {len(seqs)}")

        sample_path = settings.GENETHREAD["SAMPLE_FASTA_PATH"]
        hg = Sequence.objects.filter(is_reference_sample=True).first()
        if os.path.exists(sample_path):
            if not hg:
                hg = Sequence.objects.create(
                    title="HG002 v1.2 diploid assembly (GIAB reference)", subject_first_name="NA24385",
                    subject_last_name="HG002", format="fasta", external_path=sample_path,
                    original_filename=os.path.basename(sample_path), file_size=os.path.getsize(sample_path),
                    reference_build="HG002 Q100 v1.2 (T2T)", dna_type="Cell line (reference material)",
                    is_reference_sample=True, created_by=manager, index_status="pending",
                    details="Public Genome in a Bottle (GIAB) / NIST reference sample HG002, a consented "
                            "research cell line. Maternal and paternal haplotypes are separate contigs "
                            "(e.g. chr1_MATERNAL, chr1_PATERNAL). Used as GeneThread's sample data. "
                            "Not linked to any case.")
            if hg.index_status != "ready" and not opts["skip_sample_index"]:
                self.log("Indexing HG002 sample FASTA (roughly 15-60 seconds for ~6 GB)...")
                index_sequence.run(str(hg.pk))
                hg.refresh_from_db()
                self.log(f"  HG002 index: {hg.index_status} ({len(hg.contigs)} contigs) {hg.index_error}")
        else:
            self.log(self.style.WARNING(f"Sample FASTA not found at {sample_path}; skipped."))

        tree = Tree.objects.filter(number=45).first()
        if not tree:
            tree = Tree.objects.create(number=45, name="Carter Family Tree", case=cases["10366"],
                                       is_synthetic=True, created_by=manager)
            amanda = TreeMember.objects.create(tree=tree, first_name="Amanda", last_name="Carter", sex="female",
                                               birth_date=date(1988, 1, 1), vital_status="living",
                                               marital_status="married", pos_x=60, pos_y=40)
            gordon = TreeMember.objects.create(tree=tree, first_name="Gordon", last_name="Carter", sex="male",
                                               birth_date=date(1984, 2, 2), death_date=date(2013, 11, 20),
                                               vital_status="deceased", marital_status="married",
                                               pos_x=440, pos_y=40, sequence=seqs[1033])
            joshua = TreeMember.objects.create(tree=tree, first_name="Joshua", last_name="Carter", sex="male",
                                               birth_date=date(2009, 4, 12), vital_status="living",
                                               marital_status="single", pos_x=90, pos_y=380)
            lucy = TreeMember.objects.create(tree=tree, first_name="Lucy", last_name="Carter", sex="female",
                                             birth_date=date(2012, 10, 3), vital_status="living",
                                             marital_status="single", pos_x=410, pos_y=380)
            R = TreeRelationship.objects.create
            R(tree=tree, source=amanda, target=gordon, relationship_type="spouse",
              evidence_state="documented", start_date=date(2007, 6, 9))
            for child in (joshua, lucy):
                R(tree=tree, source=amanda, target=child, relationship_type="parent", evidence_state="documented")
                R(tree=tree, source=gordon, target=child, relationship_type="parent", evidence_state="genetic")
            R(tree=tree, source=joshua, target=lucy, relationship_type="sibling", evidence_state="hypothesized")

        smith = Tree.objects.filter(name="Smith Tree").first()
        if not smith:
            smith = Tree.objects.create(name="Smith Tree", case=cases["100203"], is_synthetic=True,
                                        created_by=manager)
            sr = TreeMember.objects.create(tree=smith, first_name="James", last_name="Smith Sr.", sex="male",
                                           vital_status="living", marital_status="divorced", pos_x=200, pos_y=40,
                                           sequence=seqs[4324])
            jr = TreeMember.objects.create(tree=smith, first_name="James", last_name="Smith Jr.", sex="male",
                                           vital_status="living", marital_status="single", pos_x=200, pos_y=320,
                                           sequence=seqs[4325])
            kim = TreeMember.objects.create(tree=smith, first_name="Kim", last_name="Smith", sex="female",
                                            vital_status="unknown", marital_status="divorced", pos_x=480, pos_y=40)
            TreeRelationship.objects.create(tree=smith, source=sr, target=kim, relationship_type="ex_spouse",
                                            evidence_state="documented", start_date=date(1995, 5, 1),
                                            end_date=date(2004, 3, 1))
            TreeRelationship.objects.create(tree=smith, source=sr, target=jr, relationship_type="parent",
                                            evidence_state="hypothesized")

        note = Note.objects.filter(title="Case 10366 Notes").first()
        if not note:
            note = Note.objects.create(title="Case 10366 Notes", content_md=NOTE_MD, case=cases["10366"],
                                       created_by=manager)
        note2 = Note.objects.filter(title="Case 103106 Notes").first()
        if not note2:
            note2 = Note.objects.create(title="Case 103106 Notes", case=cases["103106"], created_by=manager,
                                        content_md="# Case 103106 Notes\n\n- Awaiting reference sample\n")

        spread = Spread.objects.filter(number=205).first()
        if not spread:
            tabs = [
                {"id": "t1", "type": "sequence", "ref": str(seqs[1033].pk), "title": "SEQ 1033"},
                {"id": "t2", "type": "sequence", "ref": str(seqs[1030].pk), "title": "SEQ 1030"},
                {"id": "t3", "type": "case", "ref": str(cases["10366"].pk), "title": "CASE 10366"},
                {"id": "t4", "type": "note", "ref": str(note.pk), "title": "NOTES CASE 10366"},
                {"id": "t5", "type": "tree", "ref": str(tree.pk), "title": "TREE 45"},
            ]
            spread = Spread.objects.create(number=205, name="Carter-Brooks Case", case=cases["10366"],
                                           state={"tabs": tabs, "active": "t4"}, created_by=manager)
        if not Spread.objects.filter(name="Barringer-Mullins").exists():
            Spread.objects.create(name="Barringer-Mullins", case=cases["103106"], created_by=manager,
                                  state={"tabs": [{"id": "b1", "type": "case", "ref": str(cases["103106"].pk),
                                                   "title": "CASE 103106"}], "active": "b1"})

        if not AccessEvent.objects.filter(user=manager).exists():
            order = [("sequence", seqs[4324]), ("spread", spread),
                     ("spread", Spread.objects.get(name="Barringer-Mullins")), ("case", cases["103106"]),
                     ("note", note2), ("tree", smith), ("sequence", seqs[4325]), ("case", cases["100203"])]
            if hg:
                order.insert(0, ("sequence", hg))
            for kind, obj in order:
                for u in (manager, analyst):
                    AccessEvent.objects.create(user=u, kind=kind, object_id=obj.pk)
        from django.core.management import call_command
        call_command("seed_comparisons", stdout=self.stdout)
        self.log(self.style.SUCCESS("Demo data ready."))
