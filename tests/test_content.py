"""Build 1: Inhaltsdateien prüfen – inkl. Datenschutzregeln für private Fragen."""
from __future__ import annotations

import shutil
from pathlib import Path

import pytest
import yaml

from app.content import CONTENT_DIR, ContentError, validate


def test_content_is_valid():
    c = validate()
    assert "target_group" not in c.tracked_values
    assert "resident" not in c.tracked_values
    assert c.tracked_values["age"] == {"u18", "18-24", "25-29", "30-34", "35-44", "45+"}
    assert not any(h.startswith("tg_") for h in c.public_hint_ids)


def _copy(tmp_path: Path) -> Path:
    dst = tmp_path / "content"
    shutil.copytree(CONTENT_DIR, dst)
    return dst


def _edit(path: Path, fn):
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    fn(data)
    path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False), encoding="utf-8")


def test_public_hint_on_private_question_is_rejected(tmp_path):
    d = _copy(tmp_path)
    def fn(rules):
        h = next(h for h in rules["hints"] if h["id"] == "tg_careleaver")
        h.pop("private")
    _edit(d / "rules.yaml", fn)
    with pytest.raises(ContentError, match="privater Frage"):
        validate(d)


def test_routing_on_private_question_is_rejected(tmp_path):
    d = _copy(tmp_path)
    def fn(rules):
        rules["routing"].insert(0, {
            "id": "leak", "when": {"q": "target_group", "includes": "first_gen"},
            "primary": "beratung", "reason": {"de": "x", "en": "x"},
        })
    _edit(d / "rules.yaml", fn)
    with pytest.raises(ContentError, match="Routing darf nicht"):
        validate(d)


def test_unknown_option_and_missing_translation_are_reported(tmp_path):
    d = _copy(tmp_path)
    def fn(rules):
        rules["routing"][0]["when"] = {"q": "stage", "in": ["typo_value"]}
        rules["routing"][0]["reason"]["en"] = ""
    _edit(d / "rules.yaml", fn)
    with pytest.raises(ContentError) as exc:
        validate(d)
    assert "typo_value" in str(exc.value) and "'en' fehlt" in str(exc.value)


def test_tracking_private_question_is_rejected(tmp_path):
    d = _copy(tmp_path)
    def fn(qs):
        q = next(q for q in qs["questions"] if q["id"] == "resident")
        q["track"] = True
    _edit(d / "questions.yaml", fn)
    with pytest.raises(ContentError, match="private Fragen"):
        validate(d)
