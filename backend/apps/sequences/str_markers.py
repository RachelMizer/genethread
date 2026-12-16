"""STR marker catalog: the 20 CODIS core loci plus the Amelogenin sex marker.

A profile is stored on a Sequence as {"D8S1179": ["13", "15"], "AMEL": ["X", "Y"], ...}.
Alleles are repeat counts kept as strings so microvariants such as "9.3" or "30.2" are
exact. A homozygous call is stored as two equal alleles (["16", "16"]).

`ALLELES` lists plausible alleles per locus with relative weights used ONLY to generate
synthetic demonstration profiles. They are not population frequency data and must not be
used for any statistical calculation.
"""
import csv
import io
import re

# (locus, chromosome, aliases)
CODIS_CORE = [
    ("CSF1PO", "5", []), ("D3S1358", "3", []), ("D5S818", "5", []), ("D7S820", "7", []),
    ("D8S1179", "8", []), ("D13S317", "13", []), ("D16S539", "16", []), ("D18S51", "18", []),
    ("D21S11", "21", []), ("FGA", "4", []), ("TH01", "11", ["THO1", "TH1"]), ("TPOX", "2", []),
    ("vWA", "12", ["VWA"]), ("D1S1656", "1", []), ("D2S441", "2", []), ("D2S1338", "2", []),
    ("D10S1248", "10", []), ("D12S391", "12", []), ("D19S433", "19", []), ("D22S1045", "22", []),
]
SEX_MARKER = ("AMEL", "X/Y", ["AMELOGENIN", "AMG"])
MARKERS = CODIS_CORE + [SEX_MARKER]
LOCI = [m[0] for m in MARKERS]
AUTOSOMAL = [m[0] for m in CODIS_CORE]
CHROMOSOME = {m[0]: m[1] for m in MARKERS}
PANEL = "CODIS 20 core loci + Amelogenin"

_ALIAS = {}
for name, _chrom, aliases in MARKERS:
    for a in [name] + aliases:
        _ALIAS[a.upper().replace(" ", "").replace("-", "")] = name


def _range(lo, hi, extra=(), peak=None):
    vals = [str(i) for i in range(lo, hi + 1)] + list(extra)
    peak = peak if peak is not None else (lo + hi) / 2
    width = max(1.0, (hi - lo) / 3)
    return [(v, max(0.05, 1.0 - abs(float(v) - peak) / (width * 1.6))) for v in vals]


ALLELES = {  # synthetic-demo weights only (see module docstring)
    "CSF1PO": _range(7, 15, peak=11), "D3S1358": _range(12, 19, peak=16), "D5S818": _range(7, 15, peak=12),
    "D7S820": _range(6, 14, peak=10), "D8S1179": _range(8, 17, peak=13), "D13S317": _range(8, 15, peak=11.5),
    "D16S539": _range(8, 15, peak=11.5), "D18S51": _range(10, 23, peak=15),
    "D21S11": _range(27, 35, extra=("29.2", "30.2", "31.2", "32.2"), peak=30),
    "FGA": _range(18, 27, extra=("21.2", "22.2"), peak=22.5), "TH01": _range(5, 10, extra=("9.3",), peak=7.5),
    "TPOX": _range(6, 13, peak=9), "vWA": _range(13, 20, peak=17),
    "D1S1656": _range(11, 19, extra=("15.3", "16.3", "17.3"), peak=15),
    "D2S441": _range(9, 15, extra=("11.3",), peak=11.5), "D2S1338": _range(16, 26, peak=21),
    "D10S1248": _range(11, 17, peak=14), "D12S391": _range(15, 24, extra=("17.3", "18.3"), peak=19.5),
    "D19S433": _range(11, 17, extra=("13.2", "14.2", "15.2"), peak=14), "D22S1045": _range(10, 18, peak=15),
}

ALLELE_RE = re.compile(r"^\d{1,2}(\.\d)?$")


def canonical_locus(name):
    return _ALIAS.get((name or "").strip().upper().replace(" ", "").replace("-", ""))


class ProfileError(ValueError):
    pass


def normalize_profile(raw):
    """Validate {locus: [a1, a2] | "a1,a2"} and return a clean profile (catalog order)."""
    if not isinstance(raw, dict):
        raise ProfileError("A profile must map marker names to two alleles.")
    out, errors = {}, []
    for key, val in raw.items():
        locus = canonical_locus(key)
        if not locus:
            errors.append(f"Unknown marker “{key}”. Supported: {', '.join(LOCI)}.")
            continue
        if val in (None, "", []):
            continue  # no call: treated as missing, never as a mismatch
        alleles = [a.strip() for a in (val.replace(";", ",").replace("/", ",").split(",") if isinstance(val, str)
                                       else [str(x) for x in val]) if str(a).strip()]
        if len(alleles) == 1:
            alleles = alleles * 2  # homozygous written once
        if len(alleles) != 2:
            errors.append(f"{locus}: expected two alleles, got {len(alleles)}.")
            continue
        if locus == "AMEL":
            alleles = [a.upper() for a in alleles]
            if any(a not in ("X", "Y") for a in alleles):
                errors.append("AMEL alleles must be X or Y.")
                continue
            alleles.sort(key=lambda a: (a != "X", a))
        else:
            if any(not ALLELE_RE.match(a) for a in alleles):
                errors.append(f"{locus}: alleles must be repeat numbers such as 13 or 9.3.")
                continue
            alleles.sort(key=float)
        out[locus] = alleles
    if errors:
        raise ProfileError(" ".join(errors))
    return {k: out[k] for k in LOCI if k in out}


def parse_profile_csv(text):
    """CSV/TSV with a header row: Marker, Allele 1, Allele 2 (Allele 2 optional if homozygous)."""
    sample = text[:2048]
    dialect = csv.Sniffer().sniff(sample, delimiters=",\t;") if sample.strip() else csv.excel
    rows = list(csv.reader(io.StringIO(text), dialect))
    if not rows:
        raise ProfileError("The file is empty.")
    head = [h.strip().lower() for h in rows[0]]
    has_header = bool(head) and not canonical_locus(rows[0][0])
    body = rows[1:] if has_header else rows
    raw = {}
    for r in body:
        if not r or not r[0].strip():
            continue
        raw[r[0]] = [c for c in r[1:3] if c.strip()]
    if not raw:
        raise ProfileError("No marker rows found. Expected columns: Marker, Allele 1, Allele 2.")
    return normalize_profile(raw)


def profile_to_csv(profile):
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(["Marker", "Allele 1", "Allele 2"])
    for locus in LOCI:
        if locus in profile:
            w.writerow([locus] + list(profile[locus]))
    return out.getvalue()
