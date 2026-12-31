"""Build 1: API- und Datenschutz-Tests."""
from __future__ import annotations

import csv
import io

from conftest import ADMIN_TOKEN


def complete_payload(run_id, **over):
    data = {
        "run_id": run_id, "event": "complete", "lang": "de", "step": "result",
        "rule": "mentoring", "primary": "mentoring", "secondary": None,
        "hints": ["deutschlandstipendium"],
        "answers": {"phase": "bachelor", "age": "18-24", "citizenship": "de", "knows_scholarship": "yes_specific"},
    }
    data.update(over)
    return data


def test_healthz_and_index(client):
    assert client.get("/healthz").json() == {"ok": True}
    r = client.get("/")
    assert r.status_code == 200 and "ApplicAid" in r.text


def test_content_contains_questions_and_settings(client):
    data = client.get("/api/content").json()
    ids = [q["id"] for q in data["questions"]]
    assert ids[0] == "phase"
    assert "target_group" in ids  # private Frage wird an den Browser ausgeliefert …
    assert data["settings"]["show_review_markers"] is True


def test_security_headers(client):
    r = client.get("/")
    csp = r.headers["content-security-policy"]
    assert "frame-ancestors" in csp and "filesusr.com" in csp
    assert r.headers["referrer-policy"] == "no-referrer"
    assert client.get("/api/content").headers["cache-control"] == "no-store"


def test_accepts_valid_events(client, run_id):
    assert client.post("/api/event", json={"run_id": run_id, "event": "start", "lang": "de", "step": "intro"}).status_code == 204
    assert client.post("/api/event", json={"run_id": run_id, "event": "step", "lang": "en", "step": "age"}).status_code == 204
    assert client.post("/api/event", json=complete_payload(run_id)).status_code == 204
    assert client.post("/api/event", json={"run_id": run_id, "event": "cta", "lang": "de", "cta": "mentoring"}).status_code == 204


def test_rejects_private_answers(client, run_id):
    # … aber deren Antworten werden vom Server nie angenommen.
    for field, value in (("target_group", "first_gen"), ("resident", "yes")):
        payload = complete_payload(run_id, answers={field: value})
        assert client.post("/api/event", json=payload).status_code == 422, field


def test_rejects_private_hint_ids(client, run_id):
    for hint in ("tg_first_gen", "tg_any", "non_eu_resident", "non_eu_international"):
        assert client.post("/api/event", json=complete_payload(run_id, hints=[hint])).status_code == 422, hint


def test_rejects_exact_age_and_unknown_values(client, run_id):
    assert client.post("/api/event", json=complete_payload(run_id, answers={"age": "27"})).status_code == 422
    assert client.post("/api/event", json=complete_payload(run_id, answers={"phase": "astronaut"})).status_code == 422
    assert client.post("/api/event", json=complete_payload(run_id, primary="something")).status_code == 422
    assert client.post("/api/event", json=complete_payload(run_id, rule="nope")).status_code == 422


def test_rejects_extra_fields_and_bad_run_id(client, run_id):
    assert client.post("/api/event", json={**complete_payload(run_id), "email": "a@b.de"}).status_code == 422
    assert client.post("/api/event", json={**complete_payload(run_id), "name": "Max"}).status_code == 422
    assert client.post("/api/event", json=complete_payload("X" * 32)).status_code == 422
    assert client.post("/api/event", json=complete_payload("abc")).status_code == 422


def test_answers_only_on_complete(client, run_id):
    # Build 6: Antwortstand jetzt auch bei 'step' erlaubt (Abbrüche) – aber nicht bei anderen Ereignissen
    payload = {"run_id": run_id, "event": "step", "lang": "de", "step": "phase", "answers": {"phase": "bachelor"}}
    assert client.post("/api/event", json=payload).status_code == 204
    for ev in ("start", "cta", "helped", "needs_help", "explain", "back"):
        bad = {"run_id": run_id, "event": ev, "lang": "de", "step": "phase", "answers": {"phase": "bachelor"}}
        if ev == "cta":
            bad["cta"] = "beratung"
        if ev in ("helped", "needs_help"):
            bad["step"] = "result"
        assert client.post("/api/event", json=bad).status_code == 422, ev
    # Empfehlung bleibt 'complete' vorbehalten
    assert client.post("/api/event", json={**payload, "primary": "beratung"}).status_code == 422


def test_rejects_large_body(client, run_id):
    big = complete_payload(run_id, hints=["x" * 60] * 100)
    r = client.post("/api/event", json=big)
    assert r.status_code == 413


def test_export_requires_token(client):
    assert client.get("/admin/export.csv").status_code == 401
    assert client.get("/admin/export.csv?token=wrong-token-xxxxxxxx").status_code == 401


def test_export_disabled_without_token(client, monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", "")
    assert client.get("/admin/export.csv").status_code == 503


def test_export_csv(client, run_id):
    client.post("/api/event", json={"run_id": run_id, "event": "start", "lang": "de", "step": "intro"})
    client.post("/api/event", json=complete_payload(run_id))
    r = client.get("/admin/export.csv", headers={"Authorization": f"Bearer {ADMIN_TOKEN}"})
    assert r.status_code == 200
    text = r.content.decode("utf-8-sig")
    rows = list(csv.DictReader(io.StringIO(text), delimiter=";"))
    assert len(rows) == 2
    header = rows[0].keys()
    # Datenschutz: keine IP-, Zeit- oder privaten Spalten
    for forbidden in ("ip", "user_agent", "a_target_group", "a_resident"):
        assert forbidden not in header
    done = rows[1]
    assert done["event"] == "complete" and done["a_phase"] == "bachelor" and done["a_age"] == "18-24"
    assert len(done["day"]) == 10
    # Build 2: sekundengenauer Zeitstempel, beginnt mit dem Datum
    assert len(done["ts"]) == 19 and done["ts"].startswith(done["day"])
    # Token auch als Query-Parameter
    assert client.get(f"/admin/export.csv?token={ADMIN_TOKEN}").status_code == 200


# Build 8.1: Seite und statische Dateien werden nicht ungeprüft aus dem Browser-Cache genommen
def test_static_files_revalidate(client):
    for path in ("/", "/static/app.js", "/static/engine.js", "/static/styles.css"):
        r = client.get(path)
        assert r.status_code == 200, path
        assert r.headers.get("cache-control") == "no-cache", path
    # Nachfrage mit ETag → 304 ohne Inhalt (spart den Download)
    r = client.get("/static/app.js")
    etag = r.headers.get("etag")
    assert etag
    r2 = client.get("/static/app.js", headers={"If-None-Match": etag})
    assert r2.status_code == 304 and not r2.content
    assert client.get("/healthz").headers.get("cache-control") != "no-cache"
    assert client.post("/api/event", json={}).headers.get("cache-control") == "no-store"
