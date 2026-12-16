"""FASTA indexing and random access (samtools faidx compatible .fai format).

Indexing streams the file in large chunks and uses C-level byte operations, so a
multi-gigabyte assembly such as HG002 (~6 GB) indexes in about a minute without being
loaded into memory. The SHA-256 integrity hash is computed in the same pass.
"""
import hashlib
from dataclasses import dataclass, asdict

CHUNK = 32 * 1024 * 1024


@dataclass
class FaiEntry:
    name: str
    length: int
    offset: int  # byte offset of first base
    line_bases: int
    line_bytes: int

    def to_line(self):
        return f"{self.name}\t{self.length}\t{self.offset}\t{self.line_bases}\t{self.line_bytes}\n"


class FastaFormatError(ValueError):
    pass


def build_index(path, progress=None):
    """Return (entries, sha256_hex, total_bytes)."""
    entries = []
    sha = hashlib.sha256()
    pos = 0  # absolute byte position of start of current chunk
    cur = None  # dict for the record being scanned
    in_header = False
    header_buf = bytearray()
    seq_bytes = 0
    seq_newlines = 0
    first_line_pending = False
    first_line_buf = 0

    def finish():
        if cur is None:
            return
        length = seq_bytes - seq_newlines
        lb = cur["line_bases"] or length
        lby = cur["line_bytes"] or (lb + 1)
        entries.append(FaiEntry(cur["name"], length, cur["offset"], lb, lby))

    with open(path, "rb") as f:
        while True:
            chunk = f.read(CHUNK)
            if not chunk:
                break
            sha.update(chunk)
            i = 0
            n = len(chunk)
            while i < n:
                if in_header:
                    j = chunk.find(b"\n", i)
                    if j == -1:
                        header_buf += chunk[i:]
                        i = n
                        break
                    header_buf += chunk[i:j]
                    name = header_buf.decode("utf-8", "replace").strip().split()[0] if header_buf.strip() else ""
                    if not name:
                        raise FastaFormatError("Empty FASTA header.")
                    in_header = False
                    header_buf = bytearray()
                    cur = {"name": name, "offset": pos + j + 1, "line_bases": 0, "line_bytes": 0}
                    seq_bytes = seq_newlines = 0
                    first_line_pending = True
                    first_line_buf = 0
                    i = j + 1
                    continue
                # in sequence (or before first header)
                j = chunk.find(b">", i)
                # a '>' only starts a header at line start; FASTA sequence never contains '>'
                end = n if j == -1 else j
                segment = chunk[i:end]
                if cur is None:
                    if segment.strip():
                        raise FastaFormatError("File does not start with a FASTA header ('>').")
                else:
                    seq_bytes += len(segment)
                    seq_newlines += segment.count(b"\n") + segment.count(b"\r")
                    if first_line_pending:
                        k = segment.find(b"\n")
                        if k == -1:
                            first_line_buf += len(segment)
                        else:
                            line = segment[:k + 1]
                            first_line_buf += len(line)
                            cr = 1 if line.endswith(b"\r\n") else 0
                            cur["line_bytes"] = first_line_buf
                            cur["line_bases"] = first_line_buf - 1 - cr
                            first_line_pending = False
                if j == -1:
                    i = n
                else:
                    finish()
                    cur = None
                    in_header = True
                    i = j + 1
            pos += n
            if progress:
                progress(pos)
    finish()
    if not entries:
        raise FastaFormatError("No FASTA records found.")
    return entries, sha.hexdigest(), pos


def write_fai(entries, fai_path):
    with open(fai_path, "w", encoding="utf-8", newline="\n") as f:
        for e in entries:
            f.write(e.to_line())


def read_fai(fai_path):
    out = []
    with open(fai_path, "r", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 5:
                out.append(FaiEntry(parts[0], int(parts[1]), int(parts[2]), int(parts[3]), int(parts[4])))
    return out


def fetch(fasta_path, entry, start, end):
    """Return bases [start, end) (0-based, half-open) of a contig as an uppercase str."""
    start = max(0, start)
    end = min(entry.length, end)
    if end <= start:
        return ""
    lb, lby = entry.line_bases, entry.line_bytes
    b0 = entry.offset + (start // lb) * lby + (start % lb)
    b1 = entry.offset + ((end - 1) // lb) * lby + ((end - 1) % lb) + 1
    with open(fasta_path, "rb") as f:
        f.seek(b0)
        raw = f.read(b1 - b0)
    return raw.replace(b"\n", b"").replace(b"\r", b"").decode("ascii", "replace").upper()


def overview(fasta_path, entry, bins=300, sample=2000):
    """GC and N fraction across a contig by sampling `bins` evenly spaced windows."""
    bins = max(1, min(bins, 2000))
    step = entry.length / bins
    out = []
    with open(fasta_path, "rb") as f:
        for b in range(bins):
            s = int(b * step)
            e = min(entry.length, s + min(sample, max(1, int(step))))
            lb, lby = entry.line_bases, entry.line_bytes
            b0 = entry.offset + (s // lb) * lby + (s % lb)
            b1 = entry.offset + ((e - 1) // lb) * lby + ((e - 1) % lb) + 1
            f.seek(b0)
            seq = f.read(b1 - b0).replace(b"\n", b"").replace(b"\r", b"").upper()
            total = len(seq) or 1
            gc = seq.count(b"G") + seq.count(b"C")
            nn = seq.count(b"N")
            acgt = total - nn
            out.append({
                "start": s,
                "gc": round(gc / acgt, 4) if acgt else None,
                "n": round(nn / total, 4),
            })
    return out


def entry_dict(e):
    return asdict(e)
