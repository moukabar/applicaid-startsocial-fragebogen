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
