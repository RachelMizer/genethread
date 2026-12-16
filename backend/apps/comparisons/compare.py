"""Pairwise comparison of two sequences: STR markers and DNA positions.

Both results are SCREENING / INVESTIGATIVE material (Tech spec 3.5 and 3.6):
* missing loci are reported separately from mismatches and never counted against a pair;
* the compared-marker denominator is always reported;
* no "percent relatedness" or identity probability is produced. Kinship statistics
  need validated likelihood-ratio models and population frequencies, outside this tool.
"""
import re
from collections import Counter

from apps.sequences import fasta
from apps.sequences.str_markers import ALLELES, AUTOSOMAL, CHROMOSOME, LOCI, PANEL

METHOD_VERSION = "genethread-compare/1.0"

HYPOTHESES = {
    "same_source": "Same source (are both samples from one person?)",
    "parent_child": "Parent–child",
    "full_sibling": "Full siblings",
    "half_sibling": "Half siblings",
    "other_kinship": "Other kinship hypothesis",
    "exploratory": "Exploratory similarity",
}

# Positions panel: windows sampled evenly along each chromosome both files contain.
WINDOWS_PER_CONTIG = 120
WINDOW_BASES = 100
MAX_CONTIGS = 48
ACGT = set("ACGT")


# --------------------------------------------------------------------------- STR
def _range(locus, *profiles):
    """Axis for drawing a locus: its usual allele span widened to fit the observed alleles."""
    if locus == "AMEL":
        return None
    vals = [float(v) for v, _w in ALLELES[locus]]
    for p in profiles:
        vals += [float(x) for x in (p or [])]
    return [int(min(vals)), int(max(vals)) + 1]


def compare_str(left, right, hypothesis):
    left, right = left or {}, right or {}
    loci = []
    counts = Counter()
    for locus in LOCI:
        a, b = left.get(locus), right.get(locus)
        row = {"locus": locus, "chromosome": CHROMOSOME[locus], "left": a or [], "right": b or [],
               "shared": [], "sex_marker": locus == "AMEL", "range": _range(locus, a, b)}
        if not a or not b:
            row["state"] = "missing"
            counts["missing"] += 1
        else:
            shared = list((Counter(a) & Counter(b)).elements())
            row["shared"] = sorted(set(shared), key=lambda x: (not x[0].isdigit(), float(x) if x[0].isdigit() else 0, x))
            row["shared_count"] = len(shared)
            if sorted(a) == sorted(b):
                row["state"] = "match"
            elif shared:
                row["state"] = "partial"
            else:
                row["state"] = "none"
            if locus != "AMEL":
                counts[row["state"]] += 1
                counts["compared"] += 1
                counts["alleles_shared"] += len(shared)
        loci.append(row)

    compared = counts["compared"]
    summary = {
        "panel": PANEL,
        "left_loci": sum(1 for k in AUTOSOMAL if left.get(k)),
        "right_loci": sum(1 for k in AUTOSOMAL if right.get(k)),
        "compared_loci": compared,
        "missing_loci": sum(1 for r in loci if r["state"] == "missing" and not r["sex_marker"]),
        "match": counts["match"], "partial": counts["partial"], "none": counts["none"],
        "share_any": counts["match"] + counts["partial"],
        "alleles_shared": counts["alleles_shared"], "alleles_compared": compared * 2,
    }
    return {"available": bool(left) and bool(right), "left_has_profile": bool(left),
            "right_has_profile": bool(right), "loci": loci, "summary": summary,
            "assessment": assess(hypothesis, loci, summary)}


def assess(hypothesis, loci, summary):
    """Screening statement for the stated hypothesis. Never a conclusion."""
    compared = summary["compared_loci"]
    auto = [r for r in loci if not r["sex_marker"] and r["state"] != "missing"]
    caveat = ("Screening result only: requires qualified analyst review and validated statistical "
              "evaluation before any conclusion.")
    if compared == 0:
        return {"test": "none", "outcome": "not_comparable", "inconsistent_loci": [],
                "statement": "No STR loci can be compared: one or both samples have no STR profile on file."}
    if hypothesis == "same_source":
        bad = [r["locus"] for r in auto if r["state"] != "match"]
        amel = next((r for r in loci if r["locus"] == "AMEL"), None)
        if amel and amel["state"] not in ("missing", "match"):
            bad.append("AMEL")
        if not bad:
            outcome, text = "not_excluded", (f"Profiles are identical at all {compared} compared loci: "
                                            "the samples are NOT EXCLUDED as coming from the same source.")
        else:
            outcome, text = "excluded", (f"Profiles differ at {len(bad)} of {compared} compared loci: "
                                        "the samples are EXCLUDED as coming from the same source.")
        return {"test": "Identical genotypes at every compared locus", "outcome": outcome,
                "inconsistent_loci": bad, "statement": f"{text} {caveat}"}
    if hypothesis == "parent_child":
        bad = [r["locus"] for r in auto if r["state"] == "none"]
        if not bad:
            outcome, text = "not_excluded", (f"An allele is shared at all {compared} compared loci: "
                                            "a parent–child relationship is NOT EXCLUDED.")
        elif len(bad) <= 2:
            outcome, text = "inconclusive", (f"No allele is shared at {len(bad)} of {compared} compared loci "
                                            f"({', '.join(bad)}). This can result from mutation; the result is "
                                            "INCONCLUSIVE without further testing.")
        else:
            outcome, text = "excluded", (f"No allele is shared at {len(bad)} of {compared} compared loci: "
                                        "a parent–child relationship is EXCLUDED (pending review).")
        return {"test": "At least one shared allele at every compared locus", "outcome": outcome,
                "inconsistent_loci": bad, "statement": f"{text} {caveat}"}
    label = HYPOTHESES.get(hypothesis, hypothesis)
    return {"test": "Descriptive only", "outcome": "descriptive", "inconsistent_loci": [],
            "statement": (f"{label}: allele sharing is shown for review. Siblings and more distant relatives "
                          "can legitimately share no alleles at some loci, so no exclusion test is applied. "
                          "Evaluating this hypothesis requires a validated kinship likelihood-ratio model "
                          f"and population frequencies. {caveat}")}


# --------------------------------------------------------------------- positions
def _ready(seq):
    return seq.format == "fasta" and seq.index_status == "ready" and not seq.compressed


REGION_RE = re.compile(r"^(?P<base>.+):(?P<start>[\d,]+)-(?P<end>[\d,]+)$")


def _placed(entries):
    """name -> (chromosome, offset). Region-style names such as "chr1_MATERNAL:1-10000"
    (samtools faidx excerpts) are placed at their original chromosome coordinates."""
    out = {}
    for e in entries:
        m = REGION_RE.match(e.name)
        base, off = (m["base"], int(m["start"].replace(",", "")) - 1) if m else (e.name, 0)
        out.setdefault(base, (e, off))
    return out


def compare_positions(left, right):
    """Compare DNA letters at evenly spaced windows on chromosomes both files contain."""
    if not (_ready(left) and _ready(right)):
        return {"available": False, "reason": "Both sequences must be indexed, uncompressed FASTA files.",
                "contigs": [], "summary": {}}
    lp, rp = _placed(fasta.read_fai(left.fai_path)), _placed(fasta.read_fai(right.fai_path))
    pairs = []
    for base, (a, oa) in lp.items():
        if base in rp:
            b, ob = rp[base]
            lo, hi = max(oa, ob), min(oa + a.length, ob + b.length)
            if hi > lo:
                pairs.append((base, a, oa, b, ob, lo, hi))
    pairs = pairs[:MAX_CONTIGS]
    if not pairs:
        return {"available": False, "contigs": [], "summary": {},
                "reason": "The two files have no chromosome / contig positions in common, so positions "
                          "cannot be lined up."}
    out, tot = [], Counter()
    for base, a, oa, b, ob, lo, hi in pairs:
        length = hi - lo
        n_win = max(1, min(WINDOWS_PER_CONTIG, length // WINDOW_BASES))
        step = length / n_win
        bins = []
        c = Counter()
        for w in range(n_win):
            s = lo + int(w * step)
            e = min(hi, s + WINDOW_BASES)
            x = fasta.fetch(left.data_path, a, s - oa, e - oa)
            y = fasta.fetch(right.data_path, b, s - ob, e - ob)
            same = diff = miss = 0
            for p, q in zip(x, y):
                if p in ACGT and q in ACGT:
                    if p == q:
                        same += 1
                    else:
                        diff += 1
                else:
                    miss += 1
            c.update(same=same, diff=diff, missing=miss)
            bins.append({"start": s, "same": same, "diff": diff, "missing": miss})
        tot.update(c)
        out.append({"name": base, "start": lo, "end": hi, "left_name": a.name, "right_name": b.name,
                    "length_left": a.length, "length_right": b.length, "compared_length": length,
                    "positions": c["same"] + c["diff"] + c["missing"], "same": c["same"], "diff": c["diff"],
                    "missing": c["missing"], "bins": bins})
    called = tot["same"] + tot["diff"]
    used_l = {p[1].name for p in pairs}
    used_r = {p[3].name for p in pairs}
    return {"available": True, "window_bases": WINDOW_BASES, "contigs": out,
            "left_only": [e.name for e, _ in lp.values() if e.name not in used_l][:50],
            "right_only": [e.name for e, _ in rp.values() if e.name not in used_r][:50],
            "summary": {"contigs": len(out), "positions": called + tot["missing"], "same": tot["same"],
                        "diff": tot["diff"], "missing": tot["missing"],
                        "identity": round(tot["same"] / called, 4) if called else None},
            "note": ("Exploratory: compares letters at the same coordinates without alignment. Two unrelated "
                     "random sequences agree at about 25% of positions; human genomes share most of their "
                     "sequence, so high identity here is NOT evidence of identity or kinship.")}


def run(comparison):
    left, right = comparison.left, comparison.right
    return {
        "method_version": METHOD_VERSION,
        "str": compare_str(left.str_profile, right.str_profile, comparison.hypothesis),
        "positions": compare_positions(left, right),
        "inputs": {
            "left": {"number": left.number, "sha256": left.sha256, "profile_source": left.str_profile_source},
            "right": {"number": right.number, "sha256": right.sha256, "profile_source": right.str_profile_source},
        },
    }
