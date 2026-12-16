import io

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.activity.audit import verify_chain
from apps.sequences import fasta


@pytest.fixture
def seeded(db, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    settings.GENETHREAD_SYNC_JOBS = True
    settings.GENETHREAD = {**settings.GENETHREAD, "SAMPLE_FASTA_PATH": str(tmp_path / "missing.fasta")}
    call_command("seed_demo", "--skip-sample-index", stdout=io.StringIO())


def client_for(username):
    c = APIClient()
    c.force_authenticate(User.objects.get(username=username))
    return c


def test_login_and_me(seeded):
    c = APIClient(enforce_csrf_checks=False)
    assert c.post("/api/v1/auth/login/", {"username": "analyst", "password": "nope"}).status_code == 400
    r = c.post("/api/v1/auth/login/", {"username": "analyst", "password": "GeneThread!2026"})
    assert r.status_code == 200 and r.json()["role"] == "user"
    assert c.get("/api/v1/auth/me/").json()["first_name"] == "Alex"


def test_requires_auth(seeded):
    assert APIClient().get("/api/v1/cases/").status_code == 403


def test_search_by_number_and_name(seeded):
    c = client_for("analyst")
    kinds = {r["kind"] for r in c.get("/api/v1/search/?q=10366").json()["results"]}
    assert {"case", "spread", "note"} <= kinds
    names = c.get("/api/v1/search/?q=James Carter").json()["results"]
    assert any(r["kind"] == "sequence" for r in names)
    assert any(r["label"] == "Tree No. 45" for r in c.get("/api/v1/search/?q=45").json()["results"])
    assert c.get("/api/v1/search/?q=").json()["results"] == []


def test_recent_files(seeded):
    c = client_for("rachel")
    rows = c.get("/api/v1/recent/?limit=8").json()
    assert 1 <= len(rows) <= 8
    assert len({(r["kind"], r["id"]) for r in rows}) == len(rows)


def test_sequence_region_and_overview(seeded):
    c = client_for("analyst")
    seq = next(s for s in c.get("/api/v1/sequences/").json()["results"] if s["number"] == 1030)
    assert seq["index_status"] == "ready" and seq["contig_count"] == 2
    r = c.get(f"/api/v1/sequences/{seq['id']}/region/?contig=chrS1&start=19990&end=20010").json()
    assert len(r["bases"]) == 20 and r["bases"][10:] == "N" * 10
    ov = c.get(f"/api/v1/sequences/{seq['id']}/overview/?contig=chrS2&bins=10").json()
    assert len(ov["bins"]) == 10


def test_fasta_index_matches_content(tmp_path):
    p = tmp_path / "t.fa"
    p.write_bytes(b">a desc\nACGTACGTAC\nGTAC\n>b\nNNNN\r\nAC\r\n")
    entries, sha, size = fasta.build_index(str(p))
    assert [(e.name, e.length) for e in entries] == [("a", 14), ("b", 6)]
    assert fasta.fetch(str(p), entries[0], 8, 13) == "ACGTA"
    assert fasta.fetch(str(p), entries[1], 2, 6) == "NNAC"


def test_sequence_upload_validates(seeded):
    c = client_for("analyst")
    bad = io.BytesIO(b"not a fasta"); bad.name = "x.fasta"
    assert c.post("/api/v1/sequences/", {"file": bad}, format="multipart").status_code == 400
    exe = io.BytesIO(b"MZ"); exe.name = "x.exe"
    assert c.post("/api/v1/sequences/", {"file": exe}, format="multipart").status_code == 400
    ok = io.BytesIO(b">c1\nACGT\n"); ok.name = "ok.fasta"
    r = c.post("/api/v1/sequences/", {"file": ok, "subject_last_name": "Doe"}, format="multipart")
    assert r.status_code == 201 and r.json()["format"] == "fasta"


def test_case_upload_requires_pdf(seeded):
    c = client_for("analyst")
    f = io.BytesIO(b"hello"); f.name = "case.pdf"
    assert c.post("/api/v1/cases/", {"case_number": "9", "file": f}, format="multipart").status_code == 400
    f = io.BytesIO(b"%PDF-1.4 fake"); f.name = "case.pdf"
    r = c.post("/api/v1/cases/", {"case_number": "9", "file": f}, format="multipart")
    assert r.status_code == 201 and len(r.json()["file_sha256"]) == 64


def test_role_permissions(seeded):
    user, mgr = client_for("analyst"), client_for("rachel")
    note = mgr.post("/api/v1/notes/", {"title": "mgr note", "content_md": "# hi"}, format="json").json()
    assert user.patch(f"/api/v1/notes/{note['id']}/", {"title": "x"}, format="json").status_code == 403
    own = user.post("/api/v1/notes/", {"title": "mine"}, format="json").json()
    assert user.patch(f"/api/v1/notes/{own['id']}/", {"title": "mine2"}, format="json").status_code == 200
    assert user.delete(f"/api/v1/notes/{own['id']}/").status_code == 403  # users can't delete
    assert mgr.delete(f"/api/v1/notes/{own['id']}/").status_code == 204
    assert user.get("/api/v1/audit/").status_code == 403
    assert mgr.get("/api/v1/audit/").json()["chain_intact"] is True


def test_tree_graph_save(seeded):
    c = client_for("rachel")
    tree = c.post("/api/v1/trees/", {"name": "T"}, format="json").json()
    a, b = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"
    payload = {"name": "T2", "members": [
        {"id": a, "first_name": "A", "sex": "female", "pos_x": 0, "pos_y": 0},
        {"id": b, "first_name": "B", "sex": "male", "pos_x": 100, "pos_y": 0}],
        "relationships": [{"id": "33333333-3333-3333-3333-333333333333", "source": a, "target": b,
                           "relationship_type": "ex_spouse", "evidence_state": "documented"}]}
    r = c.put(f"/api/v1/trees/{tree['id']}/graph/", payload, format="json")
    assert r.status_code == 200, r.content
    assert r.json()["name"] == "T2" and len(r.json()["relationships"]) == 1
    payload["members"] = payload["members"][:1]; payload["relationships"] = []
    assert len(c.put(f"/api/v1/trees/{tree['id']}/graph/", payload, format="json").json()["members"]) == 1


def test_compile_report_and_spool(seeded):
    c = client_for("analyst")
    spread = next(r for r in c.get("/api/v1/search/?q=Carter-Brooks").json()["results"]
                  if r["kind"] == "spread")
    state = c.get(f"/api/v1/spreads/{spread['id']}/").json()["state"]
    r = c.post("/api/v1/reports/compile/", {"title": "Spread 205", "tabs": state["tabs"]}, format="json")
    assert r.status_code == 201, r.content
    rep = r.json()
    assert rep["page_count"] >= 5
    pdf = c.get(f"/api/v1/reports/{rep['id']}/pdf/")
    assert pdf.status_code == 200 and b"".join(pdf.streaming_content).startswith(b"%PDF")
    assert c.post(f"/api/v1/reports/{rep['id']}/spool/", {}, format="json").json()["status"] == "spooled"
    ok, _ = verify_chain()
    assert ok


def test_note_archive_restore_and_purge(seeded):
    from datetime import timedelta
    from django.utils import timezone
    from apps.common import archive
    from apps.notes.models import Note

    user, mgr = client_for("analyst"), client_for("rachel")
    assert mgr.get("/api/v1/auth/me/").json()["archive_days"] == 30
    mine = user.post("/api/v1/notes/", {"title": "archivable", "content_md": "x"}, format="json").json()
    other = mgr.post("/api/v1/notes/", {"title": "managers"}, format="json").json()
    assert user.post(f"/api/v1/notes/{other['id']}/archive/").status_code == 403  # not owner

    # A user may archive their own note; then it is gone for them.
    r = user.post(f"/api/v1/notes/{mine['id']}/archive/")
    assert r.status_code == 200 and r.json()["archived_at"] and r.json()["purge_at"]
    assert mine["id"] not in [n["id"] for n in user.get("/api/v1/notes/").json()["results"]]
    assert all(x["id"] != mine["id"] for x in user.get("/api/v1/search/?q=archivable").json()["results"])
    # Archive is site-manager only: list, open, download, edit and restore all refused.
    assert user.get("/api/v1/notes/?archived=1").status_code == 403
    assert user.get(f"/api/v1/notes/{mine['id']}/").status_code == 404
    assert user.get(f"/api/v1/notes/{mine['id']}/download/").status_code == 404
    assert user.patch(f"/api/v1/notes/{mine['id']}/", {"title": "x"}, format="json").status_code == 404
    assert user.post(f"/api/v1/notes/{mine['id']}/restore/").status_code == 403
    rep = user.post("/api/v1/reports/compile/", {"title": "t", "tabs": [
        {"type": "note", "ref": mine["id"], "title": "N"}]}, format="json")
    assert rep.status_code == 400  # archived note is not printable by a user

    # Site managers see and restore it.
    assert mine["id"] in [n["id"] for n in mgr.get("/api/v1/notes/?archived=1").json()["results"]]
    assert mgr.get(f"/api/v1/notes/{mine['id']}/").status_code == 200
    assert mgr.post(f"/api/v1/notes/{mine['id']}/restore/").status_code == 200
    assert mine["id"] in [n["id"] for n in user.get("/api/v1/notes/").json()["results"]]

    # Purge: kept 30 days, then deleted automatically on the next API request.
    user.post(f"/api/v1/notes/{mine['id']}/archive/")
    Note.objects.filter(pk=mine["id"]).update(archived_at=timezone.now() - timedelta(days=29))
    archive._last_run = 0.0
    user.get("/api/v1/cases/")
    assert Note.objects.filter(pk=mine["id"]).exists()  # day 29: still restorable
    Note.objects.filter(pk=mine["id"]).update(archived_at=timezone.now() - timedelta(days=31))
    archive._last_run = 0.0
    user.get("/api/v1/cases/")  # any API request triggers the (hourly) automatic purge
    assert not Note.objects.filter(pk=mine["id"]).exists()


def test_codis_specimen_ids(seeded):
    from datetime import date
    from apps.cases.models import Case
    from apps.sequences.codis import compute_specimen_ids
    from apps.sequences.models import Sequence

    # The documented example: John Sr., John Jr. and Margaret Barringer, case 103452.
    S = lambda f, l, d=date(2020, 2, 18): Sequence(subject_first_name=f, subject_last_name=l, collection_date=d)
    assert compute_specimen_ids([S("John", "Barringer Sr.")], "103452") == ["20200218-C103452"]
    assert compute_specimen_ids(
        [S("John", "Barringer Sr."), S("John", "Barringer Jr."), S("Margaret", "Barringer")], "103452"
    ) == ["20200218JB-C103452", "20200218JB2-C103452", "20200218MB-C103452"]

    # Stored IDs follow the case: a second sample adds initials to the first; removal reverts.
    mgr = client_for("rachel")
    case = Case.objects.create(case_number="103452", title="t")
    a = Sequence.objects.create(subject_first_name="John", subject_last_name="Barringer Sr.", case=case,
                                collection_date=date(2020, 2, 18))
    assert a.codis_specimen_id == "20200218-C103452"
    b = Sequence.objects.create(subject_first_name="John", subject_last_name="Barringer Jr.", case=case,
                                collection_date=date(2020, 2, 18))
    a.refresh_from_db()
    assert (a.codis_specimen_id, b.codis_specimen_id) == ("20200218JB-C103452", "20200218JB2-C103452")
    # Not editable through the API.
    mgr.patch(f"/api/v1/sequences/{a.pk}/", {"codis_specimen_id": "HACK"}, format="json")
    a.refresh_from_db()
    assert a.codis_specimen_id == "20200218JB-C103452"
    b.delete()
    a.refresh_from_db()
    assert a.codis_specimen_id == "20200218-C103452"
    assert Sequence.objects.create(subject_first_name="X", subject_last_name="Y").codis_specimen_id == ""
