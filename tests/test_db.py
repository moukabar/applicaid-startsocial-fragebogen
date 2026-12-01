"""Build 2: additive Migration – alte Datenbanken (Build 1, ohne ts) werden ergänzt, Daten bleiben."""
from __future__ import annotations

import sqlite3

from sqlalchemy import inspect

from app import db

BUILD1_SCHEMA = """
CREATE TABLE events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, day VARCHAR(10) NOT NULL, run_id VARCHAR(32) NOT NULL,
    event VARCHAR(16) NOT NULL, step VARCHAR(64), lang VARCHAR(2) NOT NULL, rule VARCHAR(64),
    primary_offer VARCHAR(64), secondary_offer VARCHAR(64), cta VARCHAR(64), embedded BOOLEAN,
    hints TEXT, answers TEXT
)
"""


def test_build1_database_gets_ts_column(tmp_path):
    path = tmp_path / "old.db"
    con = sqlite3.connect(path)
    con.execute(BUILD1_SCHEMA)
    con.execute("INSERT INTO events (day, run_id, event, lang) VALUES ('2026-11-28', '%s', 'start', 'de')" % ("a" * 32))
    con.commit()
    con.close()

    engine = db.make_engine(f"sqlite:///{path}")
    cols = {c["name"] for c in inspect(engine).get_columns("events")}
    assert "ts" in cols
    rows = list(db.iter_events(engine))
    assert len(rows) == 1 and rows[0]["ts"] is None  # alte Zeile bleibt erhalten

    db.insert_event(engine, {"day": db.today(), "ts": db.now_ts(), "run_id": "b" * 32, "event": "start", "lang": "de"})
    assert list(db.iter_events(engine))[1]["ts"] is not None

    db.make_engine(f"sqlite:///{path}")  # zweiter Start: keine doppelte Spalte, kein Fehler
