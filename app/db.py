"""Speicherung der anonymen Nutzungsereignisse.

Build 1: lokal SQLite (Datei data/usage.db). Für Railway später nur DATABASE_URL
auf Postgres setzen – SQLAlchemy Core abstrahiert den Unterschied.
Bewusst KEINE Spalten für IP, User-Agent oder Referrer.
Schema-Änderungen nur additiv (neue Spalten), nie umbenennen/löschen –
neue Spalten in ADDITIVE_COLUMNS eintragen, dann werden bestehende Datenbanken
beim Start automatisch ergänzt.
"""
from __future__ import annotations

import json
import os
from datetime import datetime
from pathlib import Path
from typing import Any, Iterator
from zoneinfo import ZoneInfo

from sqlalchemy import (Boolean, Column, Integer, MetaData, String, Table, Text,
                        create_engine, insert, inspect, select, text)
from sqlalchemy.engine import Engine

BASE_DIR = Path(__file__).resolve().parent.parent
TZ = ZoneInfo("Europe/Berlin")

metadata = MetaData()

events = Table(
    "events",
    metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    # Build 1: Datum (Europe/Berlin) für einfache Auswertung nach Tagen.
    Column("day", String(10), nullable=False, index=True),
    # Zufalls-ID eines Durchlaufs, lebt nur im Arbeitsspeicher der Seite (kein Cookie/localStorage).
    Column("run_id", String(32), nullable=False, index=True),
    Column("event", String(16), nullable=False),
    Column("step", String(64)),
    Column("lang", String(2), nullable=False),
    Column("rule", String(64)),
    Column("primary_offer", String(64)),
    Column("secondary_offer", String(64)),
    Column("cta", String(64)),
    Column("embedded", Boolean),
    Column("hints", Text),    # Semikolon-getrennte öffentliche Hinweis-IDs
    Column("answers", Text),  # JSON: nur Whitelist-Felder mit groben Kategorien
    # Build 2: sekundengenauer Zeitstempel (Europe/Berlin, "JJJJ-MM-TT HH:MM:SS") auf Wunsch
    # für Auswertungen zu Nutzungszeiten und Bearbeitungsdauer. Datenschutz-Hinweis siehe README.
    Column("ts", String(19)),
)

# Build 2: Spalten, die nach Build 1 hinzugekommen sind → werden in bestehenden DBs per ALTER TABLE ergänzt.
ADDITIVE_COLUMNS = {"ts": "VARCHAR(19)"}


def data_dir() -> Path:
    """Build 3: Auf Railway liegt die Datenbank auf dem Volume (RAILWAY_VOLUME_MOUNT_PATH,
    automatisch von Railway gesetzt), lokal im Projektordner unter data/."""
    mount = os.environ.get("RAILWAY_VOLUME_MOUNT_PATH", "").strip()
    return Path(mount) if mount else BASE_DIR / "data"


def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        directory = data_dir()
        directory.mkdir(parents=True, exist_ok=True)
        url = f"sqlite:///{directory / 'usage.db'}"
    # Railway liefert "postgres://…", SQLAlchemy erwartet "postgresql://…"
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    return url


def make_engine(url: str | None = None) -> Engine:
    url = url or database_url()
    kwargs: dict[str, Any] = {"future": True}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    engine = create_engine(url, **kwargs)
    metadata.create_all(engine)
    _add_missing_columns(engine)
    return engine


def _add_missing_columns(engine: Engine) -> None:
    """Build 2: additive Migration – fehlende Spalten ergänzen, nichts löschen oder ändern."""
    existing = {c["name"] for c in inspect(engine).get_columns("events")}
    with engine.begin() as conn:
        for name, ddl_type in ADDITIVE_COLUMNS.items():
            if name not in existing:
                conn.execute(text(f"ALTER TABLE events ADD COLUMN {name} {ddl_type}"))


def today() -> str:
    return datetime.now(TZ).date().isoformat()


def now_ts() -> str:
    """Build 2: Zeitstempel in Berliner Ortszeit, sekundengenau."""
    return datetime.now(TZ).strftime("%Y-%m-%d %H:%M:%S")


def insert_event(engine: Engine, row: dict[str, Any]) -> None:
    with engine.begin() as conn:
        conn.execute(insert(events).values(**row))


def iter_events(engine: Engine) -> Iterator[dict[str, Any]]:
    with engine.connect() as conn:
        for r in conn.execute(select(events).order_by(events.c.id)):
            row = dict(r._mapping)
            row["answers"] = json.loads(row["answers"]) if row.get("answers") else {}
            yield row
