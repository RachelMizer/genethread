"""Compile spread tabs into one watermarked PDF (server-side, reportlab + pypdf)."""
import io
import re
from datetime import datetime

from django.utils import timezone
from pypdf import PdfReader, PdfWriter
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    ListFlowable, ListItem, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
)
from reportlab.graphics.shapes import Drawing, Line, Rect, String

GRAY = colors.HexColor("#515151")
PURPLE = colors.HexColor("#764095")
BLUE = colors.HexColor("#005fa9")
BASE_COLORS = {"A": "#3fb6d8", "C": "#7fe3f5", "G": "#1b6fb3", "T": "#0d3f8a", "N": "#2a1f5c"}

styles = getSampleStyleSheet()
H1 = ParagraphStyle("gt_h1", parent=styles["Heading1"], textColor=PURPLE, fontName="Helvetica-Bold")
H2 = ParagraphStyle("gt_h2", parent=styles["Heading2"], textColor=BLUE, fontName="Helvetica-Bold")
H3 = ParagraphStyle("gt_h3", parent=styles["Heading3"], textColor=GRAY)
BODY = ParagraphStyle("gt_body", parent=styles["BodyText"], fontName="Helvetica", fontSize=10, leading=14)
SMALL = ParagraphStyle("gt_small", parent=BODY, fontSize=8, textColor=GRAY)
MONO = ParagraphStyle("gt_mono", parent=BODY, fontName="Courier", fontSize=8, leading=10)


def esc(s):
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def inline_md(text):
    t = esc(text)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"__(.+?)__", r"<b>\1</b>", t)
    t = re.sub(r"(?<!\*)\*(?!\s)(.+?)(?<!\s)\*(?!\*)", r"<i>\1</i>", t)
    t = re.sub(r"~~(.+?)~~", r"<strike>\1</strike>", t)
    t = re.sub(r"`(.+?)`", r"<font face='Courier'>\1</font>", t)
    t = re.sub(r"\[(.+?)\]\((.+?)\)", r"\1 (\2)", t)
    return t


def markdown_flowables(md):
    out, bullets, numbered, para = [], [], [], []

    def flush():
        nonlocal bullets, numbered, para
        if para:
            out.append(Paragraph(inline_md(" ".join(para)), BODY))
            para = []
        if bullets:
            out.append(ListFlowable([ListItem(Paragraph(inline_md(b), BODY)) for b in bullets],
                                    bulletType="bullet", leftIndent=14))
            bullets = []
        if numbered:
            out.append(ListFlowable([ListItem(Paragraph(inline_md(b), BODY)) for b in numbered],
                                    bulletType="1", leftIndent=14))
            numbered = []

    for raw in (md or "").splitlines():
        line = raw.rstrip()
        if not line.strip():
            flush()
            continue
        m = re.match(r"^(#{1,6})\s+(.*)", line)
        if m:
            flush()
            level = len(m.group(1))
            out.append(Paragraph(inline_md(m.group(2)), H1 if level == 1 else H2 if level == 2 else H3))
            continue
        m = re.match(r"^\s*[-*+]\s+(?:\[[ xX]\]\s+)?(.*)", line)
        if m:
            if para or numbered:
                flush()
            bullets.append(m.group(1))
            continue
        m = re.match(r"^\s*\d+[.)]\s+(.*)", line)
        if m:
            if para or bullets:
                flush()
            numbered.append(m.group(1))
            continue
        if line.startswith(">"):
            flush()
            out.append(Paragraph(f"<i>{inline_md(line.lstrip('> '))}</i>", BODY))
            continue
        if re.match(r"^\s*(---|\*\*\*|___)\s*$", line):
            flush()
            out.append(Spacer(1, 6))
            continue
        para.append(line.strip())
    flush()
    return out or [Paragraph("<i>(empty note)</i>", BODY)]


def kv_table(rows):
    data = [[Paragraph(f"<b>{esc(k)}</b>", BODY), Paragraph(esc(str(v if v not in (None, "") else "—")), BODY)]
            for k, v in rows]
    t = Table(data, colWidths=[1.9 * inch, 4.6 * inch])
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, -1), 0.25, colors.HexColor("#dddddd")),
    ]))
    return t


def sequence_band(bases, width=6.5 * inch, rows=6):
    """Mini version of the on-screen visualization: bands colored by base."""
    d = Drawing(width, rows * 14)
    d.add(Rect(0, 0, width, rows * 14, fillColor=colors.HexColor("#1a1052"), strokeColor=None))
    if not bases:
        return d
    per_row = max(1, len(bases) // rows)
    for r in range(rows):
        chunk = bases[r * per_row:(r + 1) * per_row]
        if not chunk:
            break
        w = width / len(chunk)
        y = (rows - r - 1) * 14 + 1
        for i, b in enumerate(chunk):
            d.add(Rect(i * w, y, w + 0.05, 12, fillColor=colors.HexColor(BASE_COLORS.get(b, "#2a1f5c")),
                       strokeColor=None))
    return d


def tree_drawing(tree, max_w=9.5 * inch, max_h=6 * inch):
    members = list(tree.members.all())
    rels = list(tree.relationships.all())
    if not members:
        return Paragraph("<i>(no members)</i>", BODY)
    NW, NH = 130, 62
    xs = [m.pos_x for m in members]
    ys = [m.pos_y for m in members]
    minx, miny = min(xs), min(ys)
    span_w = max(xs) - minx + NW
    span_h = max(ys) - miny + NH
    scale = min(max_w / span_w, max_h / span_h, 1.0)
    d = Drawing(span_w * scale, span_h * scale)
    pos = {}
    for m in members:
        x = (m.pos_x - minx) * scale
        y = (span_h - (m.pos_y - miny) - NH) * scale
        pos[m.id] = (x, y)
    for r in rels:
        if r.source_id in pos and r.target_id in pos:
            (x1, y1), (x2, y2) = pos[r.source_id], pos[r.target_id]
            dashed = r.evidence_state in ("hypothesized", "disputed", "unknown")
            ln = Line(x1 + NW * scale / 2, y1 + NH * scale / 2, x2 + NW * scale / 2, y2 + NH * scale / 2,
                      strokeColor=GRAY, strokeWidth=0.8)
            if dashed:
                ln.strokeDashArray = [3, 2]
            d.add(ln)
            d.add(String((x1 + x2 + NW * scale) / 2, (y1 + y2 + NH * scale) / 2 + 2,
                         r.get_relationship_type_display(), fontSize=6 * max(scale, 0.6),
                         fillColor=BLUE, textAnchor="middle"))
    for m in members:
        x, y = pos[m.id]
        head = {"female": "#ffd5d5", "male": "#d1ebff"}.get(m.sex, "#eeeeee")
        d.add(Rect(x, y, NW * scale, NH * scale, fillColor=colors.white, strokeColor=GRAY, strokeWidth=0.8))
        d.add(Rect(x, y + (NH - 14) * scale, NW * scale, 14 * scale, fillColor=colors.HexColor(head),
                   strokeColor=GRAY, strokeWidth=0.5))
        fs = 7 * max(scale, 0.6)
        d.add(String(x + 4, y + (NH - 10) * scale, f"{m.first_name} {m.last_name}".upper()[:24],
                     fontSize=fs, fillColor=GRAY))
        lines = []
        if m.birth_date:
            lines.append(f"DOB: {m.birth_date:%m/%d/%Y}")
        if m.death_date:
            lines.append(f"DOD: {m.death_date:%m/%d/%Y}")
        lines.append(f"{m.get_vital_status_display()} · {m.get_marital_status_display()}")
        for i, ln in enumerate(lines[:3]):
            d.add(String(x + 4, y + (NH - 26 - i * 11) * scale, ln, fontSize=fs * 0.95, fillColor=GRAY))
    return d


def render_tab(kind, obj, story):
    from apps.sequences import fasta

    if kind == "note":
        story.append(Paragraph(esc(obj.title), H1))
        meta = f"Note #{obj.number}" + (f" · Case {esc(obj.case.case_number)}" if obj.case_id else "")
        story.append(Paragraph(meta + f" · updated {timezone.localtime(obj.updated_at):%m/%d/%Y %I:%M %p}", SMALL))
        story.append(Spacer(1, 8))
        story.extend(markdown_flowables(obj.content_md))
    elif kind == "sequence":
        story.append(Paragraph(f"Sequence No. {obj.number}", H1))
        story.append(kv_table([
            ("Subject", obj.subject_display), ("Case No.", obj.case.case_number if obj.case_id else ""),
            ("CODIS Specimen ID", obj.codis_specimen_id), ("Blood type", obj.blood_type), ("DNA type", obj.dna_type),
            ("Sample collection date", obj.collection_date), ("Date received", obj.received_date),
            ("Format", obj.get_format_display()), ("Reference build", obj.reference_build),
            ("File", obj.original_filename), ("SHA-256", obj.sha256),
            ("Contigs / total bases", f"{len(obj.contigs or [])} / {obj.total_bases:,}"),
        ]))
        if obj.format == "fasta" and obj.index_status == "ready":
            entries = fasta.read_fai(obj.fai_path)
            if entries:
                e = entries[0]
                start = min(e.length // 2, max(0, e.length - 600))
                bases = fasta.fetch(obj.data_path, e, start, start + 600)
                story.append(Spacer(1, 10))
                story.append(Paragraph(f"Sequence excerpt: {esc(e.name)}:{start + 1:,}-{start + len(bases):,}", H3))
                story.append(sequence_band(bases))
                story.append(Spacer(1, 6))
                for i in range(0, len(bases), 100):
                    story.append(Paragraph(bases[i:i + 100], MONO))
        if obj.details:
            story.append(Spacer(1, 10))
            story.append(Paragraph("Sequence data details", H2))
            story.extend(markdown_flowables(obj.details))
        if obj.is_synthetic:
            story.append(Paragraph("SYNTHETIC DEMONSTRATION DATA: not genuine forensic evidence.", SMALL))
    elif kind == "case":
        story.append(Paragraph(f"Case No. {esc(obj.case_number)}", H1))
        story.append(kv_table([
            ("Title", obj.title), ("Subject", obj.subject_display), ("Agency", obj.agency),
            ("Jurisdiction", obj.jurisdiction), ("Case type", obj.case_type),
            ("Status", obj.get_status_display()), ("Legal basis", obj.legal_basis),
            ("Case file", obj.original_filename), ("SHA-256", obj.file_sha256),
        ]))
        if obj.description:
            story.append(Spacer(1, 8))
            story.extend(markdown_flowables(obj.description))
        if obj.file:
            story.append(Spacer(1, 8))
            story.append(Paragraph("<i>The original case file pages follow.</i>", SMALL))
    elif kind == "comparison":
        render_comparison(obj, story)
    elif kind == "tree":
        story.append(Paragraph(f"Tree No. {obj.number}: {esc(obj.name)}", H1))
        story.append(Paragraph(
            "Solid lines: documented / genetically supported. Dashed lines: hypothesized, disputed or "
            "unknown. Family-tree paths are investigative hypotheses, not identity conclusions.", SMALL))
        story.append(Spacer(1, 8))
        story.append(tree_drawing(obj))
        story.append(PageBreak())
        story.append(Paragraph("Members", H2))
        rows = [["Name", "Sex", "Born", "Died", "Status", "Marital"]]
        for m in obj.members.all():
            rows.append([f"{m.first_name} {m.last_name}", m.get_sex_display(),
                         f"{m.birth_date or ''} {m.birth_location}".strip(),
                         f"{m.death_date or ''} {m.death_location}".strip(),
                         m.get_vital_status_display(), m.get_marital_status_display()])
        t = Table(rows, repeatRows=1)
        t.setStyle(TableStyle([("FONTSIZE", (0, 0), (-1, -1), 8),
                               ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#dbd6de")),
                               ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#cccccc"))]))
        story.append(t)


STATE_COLORS = {"match": "#764095", "partial": "#bfa3d1", "none": "#e9c4cb", "missing": "#eeeeee"}
STATE_LABEL = {"match": "Same genotype", "partial": "Shares 1 allele", "none": "No shared allele",
               "missing": "Missing (not compared)"}


def identity_strip(bins, width=6.5 * inch, height=10):
    d = Drawing(width, height)
    if not bins:
        return d
    w = width / len(bins)
    for i, b in enumerate(bins):
        called = b["same"] + b["diff"]
        if not called:
            col = colors.HexColor("#dddddd")
        else:
            f = b["same"] / called
            col = colors.Color(1 - 0.54 * f, 1 - 0.75 * f, 1 - 0.42 * f)  # white -> purple
        d.add(Rect(i * w, 0, w + 0.05, height, fillColor=col, strokeColor=None))
    return d


def render_comparison(obj, story):
    res = obj.result or {}
    st, pos = res.get("str", {}), res.get("positions", {})
    side = lambda s: f"Sequence No. {s.number} · {s.subject_display}" + (
        f" · {s.codis_specimen_id}" if s.codis_specimen_id else "")
    story.append(Paragraph(f"Comparison No. {obj.number}: {esc(obj.name)}", H1))
    story.append(kv_table([
        ("Sample A", side(obj.left)), ("Sample B", side(obj.right)),
        ("Hypothesis", obj.get_hypothesis_display()), ("Case No.", obj.case.case_number if obj.case_id else ""),
        ("Method", f"{obj.method_version} · {st.get('summary', {}).get('panel', '')}"),
        ("Run", timezone.localtime(obj.run_at).strftime("%m/%d/%Y %I:%M %p") if obj.run_at else ""),
    ]))
    story.append(Spacer(1, 8))
    story.append(Paragraph("STR marker comparison", H2))
    a = st.get("assessment", {})
    if a:
        story.append(Paragraph(f"<b>{esc(a.get('test', ''))}.</b> {esc(a.get('statement', ''))}", BODY))
    s = st.get("summary", {})
    if st.get("available"):
        story.append(Paragraph(
            f"Compared loci: {s.get('compared_loci')} (missing {s.get('missing_loci')}). Same genotype "
            f"{s.get('match')}, share one allele {s.get('partial')}, no shared allele {s.get('none')}. "
            f"Shared alleles: {s.get('alleles_shared')} of {s.get('alleles_compared')}.", SMALL))
        story.append(Spacer(1, 4))
        rows = [["Locus", "Chr", "Sample A", "Sample B", "Shared", "Result"]]
        style = [("FONTSIZE", (0, 0), (-1, -1), 8), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#dbd6de")),
                 ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#cccccc"))]
        for i, r in enumerate(st.get("loci", []), 1):
            rows.append([r["locus"], r["chromosome"], ", ".join(r["left"]) or "—", ", ".join(r["right"]) or "—",
                         ", ".join(r["shared"]) or "—", STATE_LABEL[r["state"]]])
            style.append(("BACKGROUND", (5, i), (5, i), colors.HexColor(STATE_COLORS[r["state"]])))
            if r["state"] == "match":
                style.append(("TEXTCOLOR", (5, i), (5, i), colors.white))
        t = Table(rows, repeatRows=1, colWidths=[0.95 * inch, 0.45 * inch, 1.1 * inch, 1.1 * inch, 1 * inch, 1.9 * inch])
        t.setStyle(TableStyle(style))
        story.append(t)
    else:
        story.append(Paragraph("STR comparison unavailable: "
                               + ("Sample A" if not st.get("left_has_profile") else "Sample B")
                               + " has no STR profile on file.", BODY))
    story.append(Spacer(1, 10))
    story.append(Paragraph("DNA position comparison (exploratory)", H2))
    if pos.get("available"):
        ps = pos["summary"]
        ident = f"{ps['identity'] * 100:.1f}%" if ps.get("identity") is not None else "—"
        story.append(Paragraph(
            f"{ps['contigs']} shared contig(s); {ps['positions']:,} positions sampled in {pos['window_bases']}-base "
            f"windows. Same letter {ps['same']:,}, different {ps['diff']:,}, missing/N {ps['missing']:,} "
            f"(identity at called positions {ident}).", SMALL))
        story.append(Paragraph(esc(pos.get("note", "")), SMALL))
        for c in pos["contigs"][:24]:
            called = c["same"] + c["diff"]
            pct = f"{c['same'] / called * 100:.1f}%" if called else "—"
            story.append(Spacer(1, 3))
            story.append(Paragraph(f"{esc(c['name'])} · {c['compared_length']:,} bp compared · identity {pct}", SMALL))
            story.append(identity_strip(c["bins"]))
    else:
        story.append(Paragraph(esc(pos.get("reason", "Not available.")), BODY))
    if obj.notes:
        story.append(Spacer(1, 8))
        story.append(Paragraph("Analyst notes", H2))
        story.extend(markdown_flowables(obj.notes))
    story.append(Spacer(1, 6))
    story.append(Paragraph("Investigative screening material. Not an identity or kinship conclusion; "
                           "requires qualified analyst review and validated statistics.", SMALL))


def compile_pdf(items, title, user):
    """items: list of (kind, obj, tab_title). Returns PDF bytes."""
    stamp = timezone.localtime().strftime("%m/%d/%Y %I:%M %p")

    def decorate(canvas, doc):
        canvas.saveState()
        w, h = canvas._pagesize
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(GRAY)
        canvas.drawString(0.6 * inch, h - 0.4 * inch, f"GENETHREAD · {title.upper()[:80]}")
        canvas.drawRightString(w - 0.6 * inch, h - 0.4 * inch, "CONFIDENTIAL · INVESTIGATIVE LEAD MATERIAL")
        canvas.drawString(0.6 * inch, 0.4 * inch, f"Generated {stamp} by {user.username}")
        canvas.drawRightString(w - 0.6 * inch, 0.4 * inch, f"Page {doc.page}")
        canvas.restoreState()

    writer = PdfWriter()
    for kind, obj, tab_title in items:
        buf = io.BytesIO()
        size = landscape(letter) if kind == "tree" else letter
        doc = SimpleDocTemplate(buf, pagesize=size, leftMargin=0.7 * inch, rightMargin=0.7 * inch,
                                topMargin=0.7 * inch, bottomMargin=0.7 * inch, title=title)
        story = []
        render_tab(kind, obj, story)
        doc.build(story, onFirstPage=decorate, onLaterPages=decorate)
        buf.seek(0)
        for page in PdfReader(buf).pages:
            writer.add_page(page)
        if kind == "case" and obj.file:
            try:
                with open(obj.file.path, "rb") as fh:
                    for page in PdfReader(io.BytesIO(fh.read())).pages:
                        writer.add_page(page)
            except Exception:
                pass
    writer.add_metadata({"/Title": title, "/Producer": "GeneThread"})
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()
