"""Lightweight previews for non-FASTA formats (first records only)."""
import gzip
import io
from itertools import islice


def _open_text(path, compressed):
    if compressed:
        return io.TextIOWrapper(gzip.open(path, "rb"), encoding="utf-8", errors="replace")
    return open(path, "r", encoding="utf-8", errors="replace")


def fastq_preview(path, compressed, limit=20):
    from Bio.SeqIO.QualityIO import FastqGeneralIterator

    reads = []
    with _open_text(path, compressed) as fh:
        for title, seq, qual in islice(FastqGeneralIterator(fh), limit):
            quals = [ord(c) - 33 for c in qual]
            reads.append({
                "id": title.split()[0],
                "length": len(seq),
                "sequence": seq[:300],
                "mean_quality": round(sum(quals) / len(quals), 1) if quals else None,
            })
    return {"kind": "reads", "reads": reads}


def table_preview(path, compressed, fmt, limit=200):
    header = []
    rows = []
    meta = []
    with _open_text(path, compressed) as fh:
        for line in fh:
            line = line.rstrip("\r\n")
            if fmt == "vcf":
                if line.startswith("##"):
                    if len(meta) < 30:
                        meta.append(line)
                    continue
                if line.startswith("#"):
                    header = line.lstrip("#").split("\t")
                    continue
                rows.append(line.split("\t")[:12])
            else:
                delim = "\t" if "\t" in line else ","
                cells = [c.strip() for c in line.split(delim)]
                if not header:
                    header = cells
                else:
                    rows.append(cells)
            if len(rows) >= limit:
                break
    return {"kind": "table", "header": header[:12], "rows": rows, "meta": meta}
