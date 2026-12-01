"""Build 1: Tests laufen gegen eine temporäre SQLite-Datei, nie gegen data/usage.db."""
from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

ADMIN_TOKEN = "test-token-0123456789abcdef"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", ADMIN_TOKEN)
    monkeypatch.setenv("SHOW_REVIEW_MARKERS", "true")
    from fastapi.testclient import TestClient
    from app.main import create_app

    app = create_app(f"sqlite:///{tmp_path / 'test.db'}")
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def run_id():
    return "0123456789abcdef0123456789abcdef"


# Verhindert, dass der Import von app.main (der eine Standard-App erzeugt) data/usage.db anlegt.
os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")
