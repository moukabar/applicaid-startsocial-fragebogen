"""Build 3: Basic Auth, „Das hat mir geholfen“, Factsheets, Railway-Volume."""
from __future__ import annotations

import base64
import shutil
from pathlib import Path

import pytest
import yaml

from app import db
from app import factsheets as fs
from app.content import CONTENT_DIR, ContentError, validate
from conftest import ADMIN_TOKEN

RUN = "0123456789abcdef0123456789abcdef"


def basic(user: str, pw: str) -> dict:
    return {"Authorization": "Basic " + base64.b64encode(f"{user}:{pw}".encode()).decode()}


@pytest.fixture()
def auth_client(tmp_path, monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", ADMIN_TOKEN)
    monkeypatch.setenv("BASIC_AUTH_USER", "applicaid")
    monkeypatch.setenv("BASIC_AUTH_PASSWORD", "geheim-123")
    from fastapi.testclient import TestClient
    from app.main import create_app
    with TestClient(create_app(f"sqlite:///{tmp_path / 'a.db'}")) as c:
        yield c


# ---------------------------------------------------------------- Basic Auth
def test_basic_auth_protects_everything_but_healthz(auth_client):
    assert auth_client.get("/healthz").status_code == 200
    for path in ("/", "/api/content", "/embed-test", "/static/app.js"):
        r = auth_client.get(path)
        assert r.status_code == 401, path
        assert r.headers["www-authenticate"].startswith("Basic")
    assert auth_client.post("/api/event", json={"run_id": RUN, "event": "start", "lang": "de"}).status_code == 401


def test_basic_auth_accepts_correct_and_rejects_wrong(auth_client):
    good = basic("applicaid", "geheim-123")
    assert auth_client.get("/", headers=good).status_code == 200
    assert auth_client.post("/api/event", headers=good,
                            json={"run_id": RUN, "event": "start", "lang": "de", "step": "intro"}).status_code == 204
    assert auth_client.get("/", headers=basic("applicaid", "falsch")).status_code == 401
    assert auth_client.get("/", headers=basic("jemand", "geheim-123")).status_code == 401
    assert auth_client.get("/", headers={"Authorization": "Basic kaputt!!"}).status_code == 401


def test_export_with_basic_auth_uses_token_param(auth_client):
    good = basic("applicaid", "geheim-123")
    assert auth_client.get("/admin/export.csv", headers=good).status_code == 401  # Token fehlt
    assert auth_client.get(f"/admin/export.csv?token={ADMIN_TOKEN}", headers=good).status_code == 200


def test_no_auth_when_variables_empty(client):
    # Standard-Fixture ohne BASIC_AUTH_* → öffentlich wie bisher (lokal)
    assert client.get("/").status_code == 200


# ---------------------------------------------------------------- helped
def test_helped_event_logged_and_exported(client):
    assert client.post("/api/event", json={"run_id": RUN, "event": "helped", "lang": "de", "step": "result"}).status_code == 204
    assert client.post("/api/event", json={"run_id": RUN, "event": "helped", "lang": "de", "step": "age"}).status_code == 422
    assert client.post("/api/event", json={"run_id": RUN, "event": "helped", "lang": "de",
                                           "answers": {"phase": "bachelor"}}).status_code == 422
    csv_text = client.get(f"/admin/export.csv?token={ADMIN_TOKEN}").content.decode("utf-8-sig")
    assert ";helped;result;" in csv_text


# ---------------------------------------------------------------- Factsheets
def test_factsheets_in_content_and_all_sources_known(client):
    data = client.get("/api/content").json()
    assert "fachwechsel" in data["factsheets"]
    known = set(data["factsheets"])
    for q in data["questions"]:
        for s in (q.get("explain") or {}).get("sources", []):
            assert s in known
    for h in data["rules"]["hints"]:
        for s in h.get("sources", []):
            assert s in known


def _copy(tmp_path: Path) -> Path:
    dst = tmp_path / "content"
    shutil.copytree(CONTENT_DIR, dst)
    return dst


def test_unknown_factsheet_and_bad_url_are_reported(tmp_path):
    d = _copy(tmp_path)
    rules = yaml.safe_load((d / "rules.yaml").read_text(encoding="utf-8"))
    rules["hints"][0]["sources"] = ["gibt_es_nicht"]
    (d / "rules.yaml").write_text(yaml.safe_dump(rules, allow_unicode=True, sort_keys=False), encoding="utf-8")
    entries = fs.load(d)
    entries[0]["url"] = "http://unsicher.example"
    fs.path(d).write_text(fs.dump(entries), encoding="utf-8")
    with pytest.raises(ContentError) as exc:
        validate(d)
    assert "gibt_es_nicht" in str(exc.value) and "https://" in str(exc.value)


def test_free_text_source_is_rejected(tmp_path):
    d = _copy(tmp_path)
    rules = yaml.safe_load((d / "rules.yaml").read_text(encoding="utf-8"))
    rules["hints"][0]["source"] = "Factsheet „Irgendwas“"
    (d / "rules.yaml").write_text(yaml.safe_dump(rules, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ContentError, match="sources"):
        validate(d)


def test_refresh_sorts_by_citations_and_keeps_links(tmp_path):
    d = _copy(tmp_path)
    entries = fs.load(d)
    rare = next(e for e in entries if e["id"] == "kind")
    rare["url"] = "https://drive.google.com/file/d/beispiel"
    for e in entries:
        e["zitiert"] = 0
    entries.reverse()
    fs.path(d).write_text(fs.dump(entries), encoding="utf-8")
    result = fs.refresh(d)
    counts = [e["zitiert"] for e in result]
    assert counts == sorted(counts, reverse=True) and counts[0] >= 3
    assert next(e for e in fs.load(d) if e["id"] == "kind")["url"] == "https://drive.google.com/file/d/beispiel"
    validate(d)  # Datei bleibt gültig


def test_committed_factsheet_counts_are_current():
    counts = fs.count_citations()
    for e in fs.load():
        assert e["zitiert"] == counts.get(e["id"], 0), f"{e['id']}: python -m app.factsheets ausführen"


# ---------------------------------------------------------------- Railway-Volume
def test_database_on_railway_volume(tmp_path, monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("RAILWAY_VOLUME_MOUNT_PATH", str(tmp_path / "vol"))
    url = db.database_url()
    assert url == f"sqlite:///{tmp_path / 'vol' / 'usage.db'}"
    assert (tmp_path / "vol").is_dir()


# ---------------------------------------------------------------- Build 4
def test_ended_event_public_only(client):
    # Build 8: „unter 18“ ist kein Ausstieg mehr (eigenes Ergebnis nach allen Fragen)
    ok = {"run_id": RUN, "event": "ended", "lang": "de", "step": "phase", "rule": "other_phase"}
    assert client.post("/api/event", json=ok).status_code == 204
    assert client.post("/api/event", json={**ok, "step": "age", "rule": "under_18"}).status_code == 422
    # privater Ausstieg darf nie angenommen werden
    assert client.post("/api/event", json={**ok, "step": "target_group", "rule": "not_target_group"}).status_code == 422
    assert client.post("/api/event", json={**ok, "rule": "mentoring"}).status_code == 422  # Routing-Regel ist kein Ausstieg
    assert client.post("/api/event", json={**ok, "step": None}).status_code == 422
    # Build 6: Ausstieg darf den anonymen Antwortstand tragen (nur Whitelist-Werte)
    assert client.post("/api/event", json={**ok, "answers": {"phase": "other"}}).status_code == 204
    assert client.post("/api/event", json={**ok, "answers": {"target_group": "first_gen"}}).status_code == 422
    csv_text = client.get(f"/admin/export.csv?token={ADMIN_TOKEN}").content.decode("utf-8-sig")
    assert ";ended;phase;de;other_phase;" in csv_text


def test_needs_help_event(client):
    assert client.post("/api/event", json={"run_id": RUN, "event": "needs_help", "lang": "en", "step": "result"}).status_code == 204
    assert client.post("/api/event", json={"run_id": RUN, "event": "needs_help", "lang": "en", "step": "grades"}).status_code == 422
    assert client.post("/api/event", json={"run_id": RUN, "event": "needs_help", "lang": "en", "rule": "default"}).status_code == 422


def test_private_ending_must_not_be_tracked(tmp_path):
    # Build 7: not_target_group gibt es nicht mehr → Ausstieg auf privater Frage künstlich anlegen
    d = _copy(tmp_path)
    rules = yaml.safe_load((d / "rules.yaml").read_text(encoding="utf-8"))
    rules["endings"].append({"id": "test_private", "track": True, "when": {"q": "target_group", "includes": "none"},
                             "title": {"de": "x", "en": "x"}, "text": {"de": "x", "en": "x"}})
    (d / "rules.yaml").write_text(yaml.safe_dump(rules, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ContentError, match="track: false"):
        validate(d)


def test_logo_path_checked(tmp_path):
    d = _copy(tmp_path)
    offers = yaml.safe_load((d / "offers.yaml").read_text(encoding="utf-8"))
    offers["branding"]["logo"] = "/static/gibt-es-nicht.svg"
    (d / "offers.yaml").write_text(yaml.safe_dump(offers, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ContentError, match="nicht gefunden"):
        validate(d)


def test_public_endings_and_empty_podcast(client):
    data = client.get("/api/content").json()
    # Build 7: Zielgruppen-Ausstieg ersetzt durch self_help (nur Anzeige)
    # Build 8: unter 18 ist kein Ausstieg mehr, sondern ein eigenes Ergebnis (nur Anzeige)
    assert [e["id"] for e in data["rules"]["endings"]] == ["other_phase"]
    assert "when" in data["rules"]["self_help"]
    assert "when" in data["rules"]["under_18_result"]
    podcast = next(r for r in data["offers"]["resources"] if r["id"] == "podcast")
    # Build 10: Link vom Team eingetragen (ohne Tracking-Parameter)
    assert podcast["url"] == "https://open.spotify.com/show/4HSq45nwCVFPUgqwm72gIk"


# Build 4: Kontaktzeile ausgeblendet (keine E-Mail-Adresse ausgeliefert), Adresse wenn gesetzt geprüft
def test_contact_email_hidden_and_checked(client, tmp_path):
    data = client.get("/api/content").json()
    assert data["offers"]["contact"]["email"] == ""
    assert "stipendienberatung@" not in client.get("/static/app.js").text  # auch nicht im Ladefehler
    u18 = data["rules"]["under_18_result"]  # Build 8
    assert "E-Mail" not in u18["text"]["de"] and "@" not in u18["text"]["de"]
    d = _copy(tmp_path)
    offers = yaml.safe_load((d / "offers.yaml").read_text(encoding="utf-8"))
    offers["contact"]["email"] = "keine-adresse"
    (d / "offers.yaml").write_text(yaml.safe_dump(offers, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ContentError, match="contact.email"):
        validate(d)


# Build 4: Ratgeber-Ressource übernimmt den Link aus factsheets.yaml statt Platzhalter /angebot
def test_resource_link_from_factsheet(client, tmp_path):
    data = client.get("/api/content").json()
    ratgeber = next(r for r in data["offers"]["resources"] if r["id"] == "ratgeber")
    assert ratgeber["url"] == data["factsheets"]["ratgeber"]["url"]
    assert "applicaid.org/angebot" not in ratgeber["url"]
    d = _copy(tmp_path)
    offers = yaml.safe_load((d / "offers.yaml").read_text(encoding="utf-8"))
    next(r for r in offers["resources"] if r["id"] == "ratgeber")["factsheet"] = "gibt_es_nicht"
    (d / "offers.yaml").write_text(yaml.safe_dump(offers, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ContentError, match="unbekanntes Factsheet"):
        validate(d)



# Build 5: title_variants / calculator_master_if dürfen nur auf frühere Fragen verweisen
def test_title_variants_checked(tmp_path):
    d = _copy(tmp_path)
    qs = yaml.safe_load((d / "questions.yaml").read_text(encoding="utf-8"))
    rs = next(q for q in qs["questions"] if q["id"] == "remaining_semesters")
    rs["title_variants"][0]["when"] = {"q": "grades", "in": ["very_good"]}  # grades kommt später
    rs["calculator_master_if"] = {"q": "engagement", "answered": True}
    (d / "questions.yaml").write_text(yaml.safe_dump(qs, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ContentError) as e:
        validate(d)
    assert "title_variants[0].when: verweist auf spätere Frage 'grades'" in str(e.value)
    assert "calculator_master_if: verweist auf spätere Frage 'engagement'" in str(e.value)


def test_master_plan_tracked_in_csv(client):
    run = "fedcba9876543210fedcba9876543210"
    r = client.post("/api/event", json={"run_id": run, "event": "complete", "step": "result", "lang": "de",
                                        "rule": "default", "primary": "beratung",
                                        "answers": {"phase": "bachelor", "master_plan": "unsure"}})
    assert r.status_code == 204
    bad = client.post("/api/event", json={"run_id": run, "event": "complete", "step": "result", "lang": "de",
                                          "rule": "default", "primary": "beratung",
                                          "answers": {"master_plan": "vielleicht"}})
    assert bad.status_code == 422



# Build 6: Zwischenstände, Erklärung aufgeklappt, Zurück, PDF – alles anonym und geprüft
def test_build6_events(client):
    run = "abcdefabcdefabcdefabcdefabcdef12"
    base = {"run_id": run, "lang": "de"}
    post = lambda **kw: client.post("/api/event", json={**base, **kw}).status_code
    # Antwortstand bei step; private Felder und unbekannte Werte weiterhin abgelehnt
    assert post(event="step", step="grades", answers={"phase": "bachelor", "age": "18-24"}) == 204
    assert post(event="step", step="grades", answers={"resident": "yes"}) == 422
    assert post(event="step", step="grades", answers={"age": "23"}) == 422  # Zahl nur als Bereich
    # explain nur zu Fragen, ohne Antworten
    assert post(event="explain", step="remaining_semesters") == 204
    assert post(event="explain", step="result") == 422
    assert post(event="explain") == 422
    # back von Frage oder Ergebnis
    assert post(event="back", step="age") == 204
    assert post(event="back", step="result") == 204
    assert post(event="back", step="intro") == 422
    # PDF-Klick
    assert post(event="cta", step="result", cta="pdf") == 204
    csv_text = client.get(f"/admin/export.csv?token={ADMIN_TOKEN}").content.decode("utf-8-sig")
    rows = [r for r in csv_text.splitlines() if run in r]
    assert any(";step;grades;" in r and "bachelor" in r and "18-24" in r for r in rows)
    assert any(";explain;remaining_semesters;" in r for r in rows)
    assert any(";back;result;" in r for r in rows)
    assert any(";cta;" in r and ";pdf;" in r for r in rows)



# Build 7: neue Inhaltsfelder werden geprüft
def test_build7_content_checks(tmp_path):
    d = _copy(tmp_path)
    rules = yaml.safe_load((d / "rules.yaml").read_text(encoding="utf-8"))
    next(e for e in rules["endings"] if e["id"] == "other_phase")["hints"] = ["gibt_es_nicht"]
    del rules["self_help"]["title"]["en"]
    (d / "rules.yaml").write_text(yaml.safe_dump(rules, allow_unicode=True, sort_keys=False), encoding="utf-8")
    offers = yaml.safe_load((d / "offers.yaml").read_text(encoding="utf-8"))
    offers["offers"]["workshop_basics"]["open_to_all"] = "ja"
    (d / "offers.yaml").write_text(yaml.safe_dump(offers, allow_unicode=True, sort_keys=False), encoding="utf-8")
    qs = yaml.safe_load((d / "questions.yaml").read_text(encoding="utf-8"))
    next(q for q in qs["questions"] if q["id"] == "resident")["help_list"] = []
    (d / "questions.yaml").write_text(yaml.safe_dump(qs, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ContentError) as e:
        validate(d)
    msg = str(e.value)
    assert "other_phase.hints: unbekannter Hinweis 'gibt_es_nicht'" in msg
    assert "rules.self_help.title" in msg
    assert "workshop_basics.open_to_all" in msg
    assert "resident.help_list" in msg


def test_self_help_event_looks_normal(client):
    # L1: Ein Selbsthilfe-Durchlauf sendet ein ganz normales complete – keine Zielgruppen-Angabe, kein Marker
    run = "1234abcd1234abcd1234abcd1234abcd"
    ok = {"run_id": run, "event": "complete", "step": "result", "lang": "de", "rule": "mentoring_short",
          "primary": "mentoring", "answers": {"phase": "bachelor", "deadline": "lt6w"}}
    assert client.post("/api/event", json=ok).status_code == 204
    assert client.post("/api/event", json={**ok, "answers": {"target_group": "none"}}).status_code == 422
    assert client.post("/api/event", json={**ok, "rule": "self_help"}).status_code == 422


# Build 8: neue Inhaltsfelder (Options-Sichtbarkeit, Beratungs-Zeile, Vorbereitungsliste, live, U18-Ergebnis)
def test_build8_content_checks(tmp_path):
    d = _copy(tmp_path)
    rules = yaml.safe_load((d / "rules.yaml").read_text(encoding="utf-8"))
    by_id = {r["id"]: r for r in rules["routing"]}
    by_id["special_case_research"]["fallback_beratung"] = "ja"
    by_id["special_case_talk"]["prep_factsheets"] = ["gibt_es_nicht"]
    by_id["find_scholarship"]["fallback_beratung"] = True  # Beratung ist dort schon Hauptangebot
    by_id["special_case_research"]["prep_hints"] = ["phd", "gibt_es_auch_nicht"]
    del rules["under_18_result"]["text"]["en"]
    (d / "rules.yaml").write_text(yaml.safe_dump(rules, allow_unicode=True, sort_keys=False), encoding="utf-8")
    offers = yaml.safe_load((d / "offers.yaml").read_text(encoding="utf-8"))
    offers["offers"]["wissensspeicher"]["live"] = "nein"
    (d / "offers.yaml").write_text(yaml.safe_dump(offers, allow_unicode=True, sort_keys=False), encoding="utf-8")
    qs = yaml.safe_load((d / "questions.yaml").read_text(encoding="utf-8"))
    stage = next(q for q in qs["questions"] if q["id"] == "stage")
    next(o for o in stage["options"] if o["value"] == "submitted")["show_if"] = {"q": "grades", "in": ["very_good"]}
    (d / "questions.yaml").write_text(yaml.safe_dump(qs, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ContentError) as e:
        validate(d)
    msg = str(e.value)
    assert "special_case_research.fallback_beratung: muss true oder false sein" in msg
    assert "unbekanntes Factsheet 'gibt_es_nicht'" in msg
    assert "find_scholarship.fallback_beratung: Beratung ist schon" in msg
    assert "special_case_research.prep_hints: unbekannter Hinweis 'gibt_es_auch_nicht'" in msg
    assert "rules.under_18_result.text" in msg
    assert "wissensspeicher.live" in msg
    assert "stage.option submitted.show_if: verweist auf spätere Frage 'grades'" in msg


def test_build8_public_content(client):
    data = client.get("/api/content").json()
    stage = next(q for q in data["questions"] if q["id"] == "stage")
    hidden = {o["value"] for o in stage["options"] if "show_if" in o}
    assert hidden == {"submitted", "interview"}  # Fall 2/9: nur mit konkretem Stipendium
    assert data["offers"]["offers"]["wissensspeicher"]["open_to_all"] is True
    assert data["offers"]["offers"]["wissensspeicher"]["live"] is False


# Build 9: weitere Karten (also) und zentraler Wissensspeicher-Link (offer:)
def test_build9_content_checks(tmp_path):
    d = _copy(tmp_path)
    rules = yaml.safe_load((d / "rules.yaml").read_text(encoding="utf-8"))
    by_id = {r["id"]: r for r in rules["routing"]}
    by_id["interview_known"]["also"] = ["workshop_selection", "mentoring", "gibt_es_nicht"]
    next(e for e in rules["endings"] if e["id"] == "other_phase")["links"][0]["offer"] = "gibt_es_auch_nicht"
    (d / "rules.yaml").write_text(yaml.safe_dump(rules, allow_unicode=True, sort_keys=False), encoding="utf-8")
    offers = yaml.safe_load((d / "offers.yaml").read_text(encoding="utf-8"))
    next(r for r in offers["resources"] if r["id"] == "wissensspeicher")["url"] = "https://example.org"
    (d / "offers.yaml").write_text(yaml.safe_dump(offers, allow_unicode=True, sort_keys=False), encoding="utf-8")
    with pytest.raises(ContentError) as e:
        validate(d)
    msg = str(e.value)
    assert "interview_known.also: 'mentoring' ist schon" in msg
    assert "interview_known.also: unbekanntes Angebot 'gibt_es_nicht'" in msg
    assert "other_phase.link.offer: unbekanntes Angebot 'gibt_es_auch_nicht'" in msg
    assert "offers.resources.wissensspeicher: entweder 'url' oder 'offer'" in msg


def test_build9_wissensspeicher_link_central(client):
    data = client.get("/api/content").json()
    url = data["offers"]["offers"]["wissensspeicher"]["url"]
    assert url == "https://drive.google.com/drive/folders/1bnnopIeTJpSmb0HAC3CjvmIF2p4m7rQ8"
    assert next(r for r in data["offers"]["resources"] if r["id"] == "wissensspeicher")["url"] == url
    ending = next(e for e in data["rules"]["endings"] if e["id"] == "other_phase")
    assert ending["links"][0]["url"] == url
    interview = next(r for r in data["rules"]["routing"] if r["id"] == "interview_known")
    assert interview["also"] == ["workshop_selection"] and interview["secondary"] == "beratung"
