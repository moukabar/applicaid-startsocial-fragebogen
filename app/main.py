"""FastAPI-App: liefert den Fragebogen aus, nimmt anonyme Nutzungsereignisse an
und stellt einen geschützten CSV-Export bereit.

Build 1 – lokale Demo. Start: ./start.sh  (oder: uvicorn app.main:app --no-access-log)
"""
from __future__ import annotations

import base64
import csv
import io
import json
import logging
import os
import re
import secrets
from pathlib import Path
from typing import Literal, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from . import db
from .content import validate

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
load_dotenv(BASE_DIR / ".env")

MAX_BODY_BYTES = 4096  # Build 1: Ereignisse sind klein; schützt vor Missbrauch
RUN_ID_RE = re.compile(r"^[0-9a-f]{32}$")

# Build 1: Wo darf der Fragebogen eingebettet werden? Wix-HTML-Embeds laufen auf *.filesusr.com.
DEFAULT_FRAME_ANCESTORS = ("'self' https://www.applicaid.org https://applicaid.org "
                           "https://*.filesusr.com https://*.wixsite.com https://editor.wix.com")


class Event(BaseModel):
    """Ein anonymes Nutzungsereignis. Unbekannte Felder werden abgelehnt (extra=forbid)."""
    model_config = ConfigDict(extra="forbid")

    run_id: str = Field(min_length=32, max_length=32)
    # Build 3: "helped" = Button „Das hat mir geholfen, keine weitere Hilfe benötigt.“
    # Build 4: "needs_help" = Button „Ich brauche noch weitere Hilfe“; "ended" = Ausstieg (rules.yaml → endings)
    # Build 6: "explain" = Erklärung zu einer Frage aufgeklappt; "back" = Zurück-Button (Hinweise auf unklare Stellen)
    event: Literal["start", "step", "complete", "cta", "helped", "needs_help", "ended", "explain", "back"]
    lang: Literal["de", "en"]
    step: Optional[str] = Field(default=None, max_length=64)
    rule: Optional[str] = Field(default=None, max_length=64)
    primary: Optional[str] = Field(default=None, max_length=64)
    secondary: Optional[str] = Field(default=None, max_length=64)
    cta: Optional[str] = Field(default=None, max_length=64)
    embedded: Optional[bool] = None
    hints: Optional[list[str]] = Field(default=None, max_length=40)
    answers: Optional[dict[str, str]] = None


log = logging.getLogger("applicaid")


def _basic_auth_ok(header: str, user: str, password: str) -> bool:
    """Build 3: Basic-Auth-Header prüfen (zeitkonstanter Vergleich)."""
    if not header.lower().startswith("basic "):
        return False
    try:
        decoded = base64.b64decode(header[6:].strip()).decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return False
    given_user, sep, given_pw = decoded.partition(":")
    if not sep:
        return False
    ok_user = secrets.compare_digest(given_user.encode(), user.encode())
    ok_pw = secrets.compare_digest(given_pw.encode(), password.encode())
    return ok_user and ok_pw


def create_app(database_url: str | None = None) -> FastAPI:
    content = validate()  # bricht den Start ab, wenn die YAML-Dateien fehlerhaft sind
    engine = db.make_engine(database_url)
    # Build 3: Basic Auth nur, wenn BEIDE Variablen gesetzt sind (leer = öffentlich)
    auth_user = os.environ.get("BASIC_AUTH_USER", "").strip()
    auth_pw = os.environ.get("BASIC_AUTH_PASSWORD", "")
    auth_on = bool(auth_user and auth_pw)
    if os.environ.get("RAILWAY_ENVIRONMENT") and not os.environ.get("RAILWAY_VOLUME_MOUNT_PATH") \
            and not os.environ.get("DATABASE_URL"):
        log.warning("Kein Railway-Volume angebunden: Nutzungsdaten gehen bei jedem Deploy verloren!")
    show_review = os.environ.get("SHOW_REVIEW_MARKERS", "false").lower() in ("1", "true", "yes")
    frame_ancestors = os.environ.get("FRAME_ANCESTORS", "").strip() or DEFAULT_FRAME_ANCESTORS

    app = FastAPI(title="ApplicAid Orientierung", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.content = content
    app.state.engine = engine

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        # Build 3: Basic Auth (außer /healthz, damit Railways Healthcheck funktioniert)
        if auth_on and request.url.path != "/healthz":
            if not _basic_auth_ok(request.headers.get("authorization", ""), auth_user, auth_pw):
                return Response("Anmeldung erforderlich", status_code=401,
                                headers={"WWW-Authenticate": 'Basic realm="ApplicAid Orientierung", charset="UTF-8"'})
        # Build 1: Größenlimit vor dem Parsen, damit niemand große Payloads schickt.
        if request.method == "POST":
            length = request.headers.get("content-length")
            if length is None or not length.isdigit() or int(length) > MAX_BODY_BYTES:
                return JSONResponse({"detail": "Anfrage zu groß"}, status_code=413)
        response = await call_next(request)
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; "
            f"connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors {frame_ancestors}"
        )
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), interest-cohort=()"
        if request.url.path.startswith(("/api/", "/admin/")):
            response.headers["Cache-Control"] = "no-store"
        elif request.url.path in ("/", "/embed-test") or request.url.path.startswith("/static/"):
            # Build 8.1 (entwickelt als 7.1, nie separat deployt): Seite und Skripte bei jedem Aufruf kurz prüfen lassen (ETag → meist 304, kein Download).
            # Grund: Ohne Anweisung nutzten Browser nach einem Deploy stundenlang alte Dateien (z. B. alter
            # Fragenzähler); schlimmstenfalls neue app.js mit alter engine.js → leere Seite.
            response.headers["Cache-Control"] = "no-cache"
        return response

    @app.api_route("/", methods=["GET", "HEAD"], include_in_schema=False)
    def index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    @app.get("/embed-test", include_in_schema=False)
    def embed_test() -> FileResponse:
        """Lokale Vorschau, wie der Fragebogen im Wix-iframe aussieht."""
        return FileResponse(STATIC_DIR / "embed-test.html")

    @app.get("/healthz", include_in_schema=False)
    def healthz() -> dict:
        return {"ok": True}

    @app.get("/api/content")
    def get_content() -> dict:
        data = content.public_json()
        data["settings"] = {"show_review_markers": show_review}
        return data

    @app.post("/api/event", status_code=204)
    def post_event(ev: Event) -> Response:
        _validate_event(ev, content)
        db.insert_event(engine, {
            "day": db.today(),
            "ts": db.now_ts(),  # Build 2: Zeitstempel auf Wunsch
            "run_id": ev.run_id,
            "event": ev.event,
            "step": ev.step,
            "lang": ev.lang,
            "rule": ev.rule,
            "primary_offer": ev.primary,
            "secondary_offer": ev.secondary,
            "cta": ev.cta,
            "embedded": ev.embedded,
            "hints": ";".join(ev.hints) if ev.hints else None,
            "answers": json.dumps(ev.answers, ensure_ascii=False, sort_keys=True) if ev.answers else None,
        })
        return Response(status_code=204)

    @app.get("/admin/export.csv")
    def export_csv(request: Request, token: Optional[str] = None) -> StreamingResponse:
        expected = os.environ.get("ADMIN_TOKEN", "")
        if len(expected) < 16:
            raise HTTPException(503, "Export deaktiviert: ADMIN_TOKEN (mind. 16 Zeichen) in .env setzen")
        auth = request.headers.get("authorization", "")
        # Build 3: Bei aktiver Basic Auth belegt der Browser den Authorization-Header → Token dann per ?token=
        given = auth[7:] if auth.lower().startswith("bearer ") else (token or "")
        if not secrets.compare_digest(given.encode(), expected.encode()):
            raise HTTPException(401, "Token fehlt oder ist falsch")
        answer_cols = list(content.tracked_values)
        header = ["id", "day", "ts", "run_id", "event", "step", "lang", "rule", "primary_offer",
                  "secondary_offer", "cta", "embedded", "hints"] + [f"a_{c}" for c in answer_cols]

        def rows():
            buf = io.StringIO()
            writer = csv.writer(buf, delimiter=";")
            buf.write("﻿")  # BOM, damit Excel Umlaute korrekt anzeigt
            writer.writerow(header)
            yield buf.getvalue()
            for r in db.iter_events(engine):
                buf.seek(0)
                buf.truncate()
                writer.writerow([r["id"], r["day"], r["ts"] or "", r["run_id"], r["event"], r["step"] or "", r["lang"],
                                 r["rule"] or "", r["primary_offer"] or "", r["secondary_offer"] or "",
                                 r["cta"] or "", "" if r["embedded"] is None else int(r["embedded"]),
                                 r["hints"] or ""] + [r["answers"].get(c, "") for c in answer_cols])
                yield buf.getvalue()

        filename = f"applicaid-orientierung-{db.today()}.csv"
        return StreamingResponse(rows(), media_type="text/csv; charset=utf-8",
                                 headers={"Content-Disposition": f'attachment; filename="{filename}"'})

    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
    return app


def _validate_event(ev: Event, content) -> None:
    """Build 1: Whitelist-Prüfung – der Server nimmt nur bekannte, nicht-private Werte an."""
    def bad(msg: str) -> None:
        raise HTTPException(422, msg)

    if not RUN_ID_RE.match(ev.run_id):
        bad("run_id ungültig")
    step_ids = set(content.question_ids) | {"intro", "result"}
    if ev.step is not None and ev.step not in step_ids:
        bad("step unbekannt")
    if ev.event == "ended":
        # Build 4: nur öffentliche Ausstiege; private (track: false) sendet der Browser nie
        if ev.rule not in content.public_ending_ids:
            bad("Ausstieg unbekannt oder privat")
        if ev.step not in set(content.question_ids):
            bad("step fehlt")
    elif ev.rule is not None and ev.rule not in content.rule_ids:
        bad("rule unbekannt")
    for key in ("primary", "secondary"):
        val = getattr(ev, key)
        if val is not None and val not in content.offer_ids:
            bad(f"{key} unbekannt")
    # Build 6: "pdf" = Button „Ergebnis als PDF speichern“
    if ev.cta is not None and ev.cta not in (content.offer_ids | content.resource_ids | {"pdf"}):
        bad("cta unbekannt")
    for h in ev.hints or []:
        if h not in content.public_hint_ids:
            bad("Hinweis unbekannt oder privat")
    for key, val in (ev.answers or {}).items():
        allowed = content.tracked_values.get(key)
        if allowed is None:
            bad(f"Feld '{key}' wird nicht gespeichert")
        if val not in allowed:
            bad(f"Wert für '{key}' unbekannt")
    # Nur zum jeweiligen Ereignistyp passende Felder
    # Build 6: Antwortstand auch bei 'step' und 'ended' (Abbrüche auswertbar) – gleiche Whitelist wie oben
    if ev.answers and ev.event not in ("complete", "step", "ended"):
        bad("Antworten nur bei 'step', 'complete' oder 'ended'")
    if ev.event != "complete" and (ev.hints or ev.primary or ev.secondary):
        bad("Empfehlung nur bei 'complete'")
    if ev.event == "explain" and ev.step not in set(content.question_ids):
        bad("Erklärung nur zu einer Frage")
    if ev.event == "back" and ev.step not in set(content.question_ids) | {"result"}:
        bad("Zurück nur von einer Frage oder der Ergebnisseite")
    if ev.rule and ev.event not in ("complete", "ended"):
        bad("rule nur bei 'complete' oder 'ended'")
    if ev.event == "cta" and not ev.cta:
        bad("cta fehlt")
    # Build 3: "helped" trägt keine weiteren Angaben außer Schritt "result"
    if ev.event in ("helped", "needs_help") and ev.step not in (None, "result"):
        bad("Rückmeldung nur auf der Ergebnisseite")
    if ev.event != "cta" and ev.cta:
        bad("cta nur bei Ereignis 'cta'")


app = create_app()
