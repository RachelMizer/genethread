import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.comparisons.compare import compare_str
from apps.comparisons.models import Comparison
from apps.sequences.models import Sequence
from apps.sequences.str_markers import ProfileError, normalize_profile, parse_profile_csv

from .test_api import client_for, seeded  # noqa: F401  (fixture)


def test_profile_parsing():
    p = parse_profile_csv("Marker,Allele 1,Allele 2\nTHO1,9.3,6\nvwa,17,\nAmelogenin,Y,X\n")
    assert p == {"TH01": ["6", "9.3"], "vWA": ["17", "17"], "AMEL": ["X", "Y"]}
    with pytest.raises(ProfileError):
        normalize_profile({"D99S1": ["1", "2"]})
    with pytest.raises(ProfileError):
        normalize_profile({"FGA": ["21", "x"]})


def test_str_states_and_assessment():
    a = {"FGA": ["21", "22"], "TH01": ["6", "7"], "TPOX": ["8", "8"], "AMEL": ["X", "Y"]}
    b = {"FGA": ["21", "22"], "TH01": ["7", "9.3"], "TPOX": ["11", "12"], "AMEL": ["X", "Y"]}
    r = compare_str(a, b, "parent_child")
    state = {x["locus"]: x["state"] for x in r["loci"]}
    assert (state["FGA"], state["TH01"], state["TPOX"], state["CSF1PO"]) == ("match", "partial", "none", "missing")
    s = r["summary"]
    assert (s["compared_loci"], s["match"], s["partial"], s["none"]) == (3, 1, 1, 1)
    assert r["assessment"]["outcome"] == "inconclusive" and r["assessment"]["inconsistent_loci"] == ["TPOX"]
    assert compare_str(a, a, "same_source")["assessment"]["outcome"] == "not_excluded"
    assert compare_str(a, b, "same_source")["assessment"]["outcome"] == "excluded"
    assert compare_str(a, b, "full_sibling")["assessment"]["outcome"] == "descriptive"
    assert compare_str(a, {}, "exploratory")["assessment"]["outcome"] == "not_comparable"


def test_seeded_profiles_follow_pedigree(seeded):
    # seed_demo runs seed_comparisons: profiles exist; documented parent->child pairs share alleles
    seqs = Sequence.objects.filter(is_synthetic=True)
    assert seqs.exists() and all(s.str_profile for s in seqs)
    c = Comparison.objects.get(name__startswith="Smith Sr.")
    assert c.result["str"]["available"] and c.result["positions"]["available"]


def test_comparison_api_permissions_tabs_and_report(seeded):
    user, mgr = client_for("analyst"), client_for("rachel")
    a, b = Sequence.objects.filter(is_synthetic=True).order_by("number")[:2]
    # profile upload by CSV (owner rachel only; analyst refused)
    csv_file = lambda: SimpleUploadedFile("p.csv", b"Marker,Allele 1,Allele 2\nFGA,21,24\nTH01,6,9.3\n")
    assert user.put(f"/api/v1/sequences/{a.id}/str-profile/", {"file": csv_file()}, format="multipart").status_code == 403
    r = mgr.put(f"/api/v1/sequences/{a.id}/str-profile/", {"file": csv_file()}, format="multipart")
    assert r.status_code == 200 and r.json()["str_profile"]["TH01"] == ["6", "9.3"]
    assert b"FGA,21,24" in mgr.get(f"/api/v1/sequences/{a.id}/str-profile/?download=1").content

    # any user can create a comparison; same sequence twice is refused
    assert user.post("/api/v1/comparisons/", {"left": a.id, "right": a.id}, format="json").status_code == 400
    r = user.post("/api/v1/comparisons/", {"left": a.id, "right": b.id, "hypothesis": "parent_child"}, format="json")
    assert r.status_code == 201, r.content
    cmp = r.json()
    assert cmp["number"] and cmp["result"]["str"]["summary"]["compared_loci"] == 2
    assert cmp["name"] and cmp["case"]  # defaults from the sequences
    # the sequences of a saved comparison cannot be swapped
    assert user.patch(f"/api/v1/comparisons/{cmp['id']}/", {"right": a.id}, format="json").status_code == 400
    assert user.post(f"/api/v1/comparisons/{cmp['id']}/rerun/").status_code == 200
    assert mgr.delete(f"/api/v1/sequences/{b.id}/").status_code == 400  # protected while compared
    # searchable, recent, usable as a spread tab and printable
    assert any(x["kind"] == "comparison" for x in user.get(f"/api/v1/search/?q={cmp['number']}").json()["results"])
    assert user.get(f"/api/v1/comparisons/{cmp['id']}/").status_code == 200
    assert user.get("/api/v1/recent/?kind=comparison").json()[0]["id"] == cmp["id"]
    tab = {"id": "c1", "type": "comparison", "ref": cmp["id"], "title": f"CMP {cmp['number']}"}
    assert user.post("/api/v1/spreads/", {"name": "s", "state": {"tabs": [tab], "active": "c1"}},
                     format="json").status_code == 201
    rep = user.post("/api/v1/reports/compile/", {"title": "t", "tabs": [tab]}, format="json")
    assert rep.status_code == 201 and rep.json()["page_count"] >= 1
    # deleting comparisons is a manager action
    assert user.delete(f"/api/v1/comparisons/{cmp['id']}/").status_code == 403
    assert mgr.delete(f"/api/v1/comparisons/{cmp['id']}/").status_code == 204
