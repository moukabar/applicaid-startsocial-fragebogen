"""Lädt und prüft die Inhalte aus content/*.yaml.

Build 1: Die YAML-Dateien sind die einzige Quelle für Fragen, Regeln und Texte,
damit das Team Inhalte ohne Code-Änderung pflegen kann. Dieses Modul prüft beim
Start (und per `python -m app.content`), dass alle Verweise stimmen und dass
keine private Angabe über eine gesendete ID nach außen dringen kann.
"""
from __future__ import annotations

import re

import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

from . import factsheets as factsheet_store

CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"
LANGS = ("de", "en")
QUESTION_TYPES = {"single", "multi", "number"}
OFFER_IDS_KEY = "offers"


class ContentError(ValueError):
    """Fehler in den Inhaltsdateien – Meldung ist für das Team verständlich formuliert."""


@dataclass
class Content:
    questions: list[dict[str, Any]]
    intro: dict[str, Any]
    offers: dict[str, Any]
    rules: dict[str, Any]
    # Build 3: Factsheets (Kennung → Titel + optional direkter Link)
    factsheets: dict[str, dict[str, Any]] = field(default_factory=dict)
    # Build 1: Whitelist für das Tracking – nur diese Felder/Werte nimmt der Server an.
    tracked_values: dict[str, set[str]] = field(default_factory=dict)
    public_hint_ids: set[str] = field(default_factory=set)
    # Build 4: Ausstiege, deren id gesendet werden darf (track: true)
    public_ending_ids: set[str] = field(default_factory=set)
    rule_ids: set[str] = field(default_factory=set)
    question_ids: list[str] = field(default_factory=list)

    @property
    def offer_ids(self) -> set[str]:
        return set(self.offers["offers"].keys())

    @property
    def resource_ids(self) -> set[str]:
        return {r["id"] for r in self.offers.get("resources", [])}

    def public_json(self) -> dict[str, Any]:
        """Alles, was der Browser braucht (inkl. privater Fragen – die bleiben im Browser)."""
        return {
            "intro": self.intro,
            "questions": self.questions,
            "offers": self.offers,
            "rules": self.rules,
            "factsheets": self.factsheets,
        }


def _load_yaml(name: str, content_dir: Path) -> dict[str, Any]:
    path = content_dir / name
    try:
        with path.open(encoding="utf-8") as fh:
            data = yaml.safe_load(fh)
    except yaml.YAMLError as exc:  # pragma: no cover - Meldung direkt aus PyYAML
        raise ContentError(f"{name}: YAML-Syntaxfehler: {exc}") from exc
    if not isinstance(data, dict):
        raise ContentError(f"{name}: Datei ist leer oder kein Objekt")
    return data


def _check_i18n(value: Any, where: str, errors: list[str], allow_empty: bool = False) -> None:
    if not isinstance(value, dict):
        errors.append(f"{where}: muss de/en enthalten")
        return
    for lang in LANGS:
        text = value.get(lang)
        if text is None or (not allow_empty and not str(text).strip()):
            errors.append(f"{where}: Text für '{lang}' fehlt")


def _option_values(q: dict[str, Any]) -> set[str]:
    return {str(o["value"]) for o in q.get("options", [])}


def _bucket_values(q: dict[str, Any]) -> set[str]:
    return {str(b["value"]) for b in q.get("track_buckets", [])}


def _walk_condition(cond: Any, where: str, qmap: dict[str, dict], named: dict[str, Any],
                    errors: list[str], seen_refs: tuple[str, ...] = ()) -> set[str]:
    """Prüft eine Bedingung und gibt alle referenzierten Frage-IDs zurück."""
    refs: set[str] = set()
    if not isinstance(cond, dict) or not cond:
        errors.append(f"{where}: Bedingung ist leer oder ungültig")
        return refs
    if "all" in cond or "any" in cond:
        key = "all" if "all" in cond else "any"
        items = cond[key]
        if not isinstance(items, list) or not items:
            errors.append(f"{where}: '{key}' braucht eine nicht-leere Liste")
            return refs
        for i, sub in enumerate(items):
            refs |= _walk_condition(sub, f"{where}.{key}[{i}]", qmap, named, errors, seen_refs)
        return refs
    if "not" in cond:
        return _walk_condition(cond["not"], f"{where}.not", qmap, named, errors, seen_refs)
    if "ref" in cond:
        name = cond["ref"]
        if name not in named:
            errors.append(f"{where}: unbekannte Bedingung ref '{name}'")
            return refs
        if name in seen_refs:
            errors.append(f"{where}: zirkuläre Bedingung '{name}'")
            return refs
        return _walk_condition(named[name], f"conditions.{name}", qmap, named, errors, seen_refs + (name,))
    qid = cond.get("q")
    if qid not in qmap:
        errors.append(f"{where}: unbekannte Frage '{qid}'")
        return refs
    refs.add(qid)
    q = qmap[qid]
    ops = set(cond) - {"q"}
    if not ops:
        errors.append(f"{where}: kein Vergleich angegeben (in/includes/gte/lte/answered)")
    for op in ops:
        if op in ("in", "includes"):
            vals = cond[op] if op == "in" else [cond[op]]
            if q["type"] == "number":
                errors.append(f"{where}: '{op}' passt nicht zu Zahlenfrage '{qid}' (gte/lte nutzen)")
                continue
            if op == "includes" and q["type"] != "multi":
                errors.append(f"{where}: 'includes' nur für Mehrfachauswahl ('{qid}' ist {q['type']})")
            if op == "in" and q["type"] == "multi":
                errors.append(f"{where}: für Mehrfachauswahl '{qid}' bitte 'includes' nutzen")
            for v in vals:
                if q["type"] in ("single", "multi") and str(v) not in _option_values(q):
                    errors.append(f"{where}: Frage '{qid}' hat keine Option '{v}'")
        elif op in ("gte", "lte"):
            if q["type"] != "number":
                errors.append(f"{where}: '{op}' nur für Zahlenfragen ('{qid}' ist {q['type']})")
            if not isinstance(cond[op], (int, float)):
                errors.append(f"{where}: '{op}' braucht eine Zahl")
        elif op == "answered":
            pass
        else:
            errors.append(f"{where}: unbekannter Operator '{op}'")
    return refs


def _check_sources(item: dict[str, Any], where: str, known: set[str], errors: list[str]) -> None:
    """Build 3: Quellen sind Kennungen aus factsheets.yaml (Freitext 'source' gibt es nicht mehr)."""
    if "source" in item:
        errors.append(f"{where}: 'source' (Freitext) ersetzen durch 'sources: [kennung]' aus factsheets.yaml")
    srcs = item.get("sources")
    if srcs is None:
        return
    if not isinstance(srcs, list) or not srcs:
        errors.append(f"{where}.sources: muss eine Liste von Kennungen sein, z. B. [fachwechsel]")
        return
    for s in srcs:
        if str(s) not in known:
            errors.append(f"{where}.sources: unbekanntes Factsheet '{s}' – in content/factsheets.yaml ergänzen")


def _check_rule_extras(r: dict, where: str, factsheet_ids: set[str], errors: list[str]) -> None:
    """Build 8: kleine Beratungs-Zeile und Vorbereitungsliste an Empfehlungsregeln."""
    for key in ("fallback_beratung",):
        if key in r and not isinstance(r[key], bool):
            errors.append(f"{where}.{key}: muss true oder false sein")
    if r.get("fallback_beratung") and "beratung" in (r.get("primary"), r.get("secondary")):
        errors.append(f"{where}.fallback_beratung: Beratung ist schon Haupt- oder Zusatzangebot")
    prep = r.get("prep_factsheets")
    if prep is not None:
        if not isinstance(prep, list):
            errors.append(f"{where}.prep_factsheets: braucht eine Liste")
        else:
            for fid in prep:
                if fid not in factsheet_ids:
                    errors.append(f"{where}.prep_factsheets: unbekanntes Factsheet '{fid}'")


def _check_also(r: dict, where: str, offer_ids: set[str], errors: list[str]) -> None:
    """Build 9: weitere Angebotskarten unter „Auch hilfreich“ (nur Anzeige, nicht in der CSV)."""
    also = r.get("also")
    if also is None:
        return
    if not isinstance(also, list):
        errors.append(f"{where}.also: braucht eine Liste")
        return
    seen = {r.get("primary"), r.get("secondary")}
    for oid in also:
        if oid not in offer_ids:
            errors.append(f"{where}.also: unbekanntes Angebot '{oid}'")
        elif oid in seen:
            errors.append(f"{where}.also: '{oid}' ist schon Haupt- oder Zusatzangebot bzw. doppelt")
        seen.add(oid)
    if r.get("fallback_beratung") and "beratung" in also:
        errors.append(f"{where}.fallback_beratung: Beratung ist schon als Karte (also) dabei")


def _resolve_offer_link(item: dict, where: str, offers_map: dict, errors: list[str]) -> None:
    """Build 9: 'offer: <id>' übernimmt den Link aus offers.yaml (eine Pflegestelle, z. B. Wissensspeicher)."""
    oid = item.get("offer")
    if not oid:
        return
    if oid not in offers_map:
        errors.append(f"{where}.offer: unbekanntes Angebot '{oid}'")
    elif item.get("url"):
        errors.append(f"{where}: entweder 'url' oder 'offer' angeben, nicht beides")
    else:
        item["url"] = offers_map[oid].get("url", "")


def validate(content_dir: Path = CONTENT_DIR) -> Content:
    qdata = _load_yaml("questions.yaml", content_dir)
    offers = _load_yaml("offers.yaml", content_dir)
    rules = _load_yaml("rules.yaml", content_dir)
    errors: list[str] = []

    # Build 3: Factsheet-Liste prüfen
    fs_map: dict[str, dict[str, Any]] = {}
    for idx, e in enumerate(factsheet_store.load(content_dir)):
        fid = str(e.get("id") or "")
        where = f"factsheets[{idx}] ({fid})"
        if not fid:
            errors.append(f"{where}: id fehlt")
            continue
        if fid in fs_map:
            errors.append(f"{where}: doppelte id")
        url = str(e.get("url") or "").strip()
        if url and not url.startswith("https://"):
            errors.append(f"{where}: url muss leer sein oder mit https:// beginnen")
        if not str(e.get("title") or "").strip():
            errors.append(f"{where}: title fehlt")
        fs_map[fid] = {"title": str(e.get("title")), "url": url}

    intro = qdata.get("intro", {})
    for key in ("title", "text", "privacy", "start"):
        _check_i18n(intro.get(key), f"questions.intro.{key}", errors)

    questions = qdata.get("questions") or []
    qmap: dict[str, dict] = {}
    for idx, q in enumerate(questions):
        qid = q.get("id")
        where = f"questions[{idx}] ({qid})"
        if not qid:
            errors.append(f"{where}: id fehlt")
            continue
        if qid in qmap:
            errors.append(f"{where}: doppelte id")
        qmap[qid] = q
        if q.get("type") not in QUESTION_TYPES:
            errors.append(f"{where}: type muss single/multi/number sein")
        if "track" not in q:
            errors.append(f"{where}: 'track' muss explizit true oder false sein")
        if q.get("private") and q.get("track"):
            errors.append(f"{where}: private Fragen dürfen nicht getrackt werden")
        if q.get("type") == "multi" and q.get("track"):
            errors.append(f"{where}: Mehrfachauswahl wird in Build 1 nicht getrackt")
        _check_i18n(q.get("title"), f"{where}.title", errors)
        if "help" in q:
            _check_i18n(q["help"], f"{where}.help", errors)
        if "explain" in q:
            _check_i18n(q["explain"].get("title"), f"{where}.explain.title", errors)
            _check_i18n(q["explain"].get("text"), f"{where}.explain.text", errors)
            _check_sources(q["explain"], f"{where}.explain", set(fs_map), errors)
        if q.get("type") in ("single", "multi"):
            opts = q.get("options") or []
            if len(opts) < 2:
                errors.append(f"{where}: mindestens 2 Optionen nötig")
            seen: set[str] = set()
            for o in opts:
                v = str(o.get("value"))
                if v in seen:
                    errors.append(f"{where}: doppelter Optionswert '{v}'")
                seen.add(v)
                _check_i18n(o.get("label"), f"{where}.option {v}", errors)
                if o.get("exclusive") and q.get("type") != "multi":
                    errors.append(f"{where}.option {v}: 'exclusive' nur bei Mehrfachauswahl")
        if q.get("type") == "number":
            if q.get("track") and not q.get("track_buckets"):
                errors.append(f"{where}: Zahlenfragen werden nur als Gruppen (track_buckets) gespeichert")
            maxes = [b.get("max") for b in q.get("track_buckets", [])]
            if maxes != sorted(maxes):
                errors.append(f"{where}: track_buckets müssen aufsteigend sortiert sein")

    named = rules.get("conditions") or {}
    private_q = {qid for qid, q in qmap.items() if not q.get("track")}

    # show_if prüfen (Reihenfolge: nur auf frühere Fragen verweisen)
    for idx, q in enumerate(questions):
        if "show_if" in q:
            refs = _walk_condition(q["show_if"], f"questions.{q['id']}.show_if", qmap, named, errors)
            earlier = {x["id"] for x in questions[:idx]}
            for r in refs - earlier:
                errors.append(f"questions.{q['id']}.show_if: verweist auf spätere Frage '{r}'")
        # Build 7: Hilfetext als Liste
        if "help_list" in q:
            if not isinstance(q["help_list"], list) or not q["help_list"]:
                errors.append(f"questions.{q['id']}.help_list: braucht eine nicht-leere Liste")
            else:
                for li, item in enumerate(q["help_list"]):
                    _check_i18n(item, f"questions.{q['id']}.help_list[{li}]", errors)
        # Build 8: Optionen mit Sichtbarkeitsbedingung – nur frühere Fragen
        for o in q.get("options") or []:
            if "show_if" in o:
                ow = f"questions.{q['id']}.option {o.get('value')}.show_if"
                before = {x["id"] for x in questions[:idx]}
                for ref in _walk_condition(o["show_if"], ow, qmap, named, errors) - before:
                    errors.append(f"{ow}: verweist auf spätere Frage '{ref}'")
        # Build 5: Titel-Varianten und Master-Feld der Rechenhilfe – nur frühere Fragen
        earlier = {x["id"] for x in questions[:idx]}
        variants = q.get("title_variants")
        if variants is not None:
            if not isinstance(variants, list) or not variants:
                errors.append(f"questions.{q['id']}.title_variants: braucht eine nicht-leere Liste")
            else:
                for vi, v in enumerate(variants):
                    vw = f"questions.{q['id']}.title_variants[{vi}]"
                    if not isinstance(v, dict):
                        errors.append(f"{vw}: ungültig (erwartet when + title)")
                        continue
                    _check_i18n(v.get("title"), f"{vw}.title", errors)
                    for r in _walk_condition(v.get("when"), f"{vw}.when", qmap, named, errors) - earlier:
                        errors.append(f"{vw}.when: verweist auf spätere Frage '{r}'")
        if "calculator_master_if" in q:
            cw = f"questions.{q['id']}.calculator_master_if"
            if not q.get("calculator"):
                errors.append(f"{cw}: nur zusammen mit calculator: true")
            for r in _walk_condition(q["calculator_master_if"], cw, qmap, named, errors) - earlier:
                errors.append(f"{cw}: verweist auf spätere Frage '{r}'")

    offer_ids = set((offers.get("offers") or {}).keys())
    for oid, offer in (offers.get("offers") or {}).items():
        for key in ("title", "summary", "cta"):
            _check_i18n(offer.get(key), f"offers.{oid}.{key}", errors)
        if not str(offer.get("url", "")).startswith("https://"):
            errors.append(f"offers.{oid}.url muss mit https:// beginnen")
    _check_i18n(offers.get("disclaimer"), "offers.disclaimer", errors)

    rule_ids: set[str] = set()
    for idx, r in enumerate(rules.get("routing") or []):
        rid = r.get("id", f"#{idx}")
        where = f"rules.routing.{rid}"
        if rid in rule_ids:
            errors.append(f"{where}: doppelte id")
        rule_ids.add(rid)
        refs = _walk_condition(r.get("when"), f"{where}.when", qmap, named, errors)
        # Build 1: Datenschutz – gesendete Regel-ID/Empfehlung darf nicht von privaten Fragen abhängen.
        for p in refs & private_q:
            errors.append(f"{where}: Routing darf nicht von privater Frage '{p}' abhängen")
        for key in ("primary", "secondary"):
            if r.get(key) and r[key] not in offer_ids:
                errors.append(f"{where}.{key}: unbekanntes Angebot '{r[key]}'")
        if not r.get("primary"):
            errors.append(f"{where}: primary fehlt")
        if r.get("primary") and r.get("primary") == r.get("secondary"):
            errors.append(f"{where}: primary und secondary sind gleich")
        _check_i18n(r.get("reason"), f"{where}.reason", errors)
        _check_rule_extras(r, where, set(fs_map), errors)
        _check_also(r, where, offer_ids, errors)
    default = rules.get("default") or {}
    if default.get("primary") not in offer_ids:
        errors.append("rules.default.primary: unbekanntes Angebot")
    if default.get("secondary") and default["secondary"] not in offer_ids:
        errors.append("rules.default.secondary: unbekanntes Angebot")
    _check_i18n(default.get("reason"), "rules.default.reason", errors)
    _check_rule_extras(default, "rules.default", set(fs_map), errors)
    _check_also(default, "rules.default", offer_ids, errors)
    rule_ids.add("default")

    public_hints: set[str] = set()
    hint_ids: set[str] = set()
    for idx, h in enumerate(rules.get("hints") or []):
        hid = h.get("id", f"#{idx}")
        where = f"rules.hints.{hid}"
        if hid in hint_ids:
            errors.append(f"{where}: doppelte id")
        hint_ids.add(hid)
        refs = _walk_condition(h.get("when"), f"{where}.when", qmap, named, errors)
        if refs & private_q and not h.get("private"):
            errors.append(f"{where}: hängt von privater Frage ab ({', '.join(sorted(refs & private_q))}) "
                          "→ 'private: true' setzen, sonst verrät die gesendete Hinweis-ID die Antwort")
        if not h.get("private"):
            public_hints.add(hid)
        _check_i18n(h.get("title"), f"{where}.title", errors)
        _check_i18n(h.get("text"), f"{where}.text", errors)
        if "self_help_text" in h:  # Build 7: Fassung fürs Selbsthilfe-Ergebnis
            _check_i18n(h.get("self_help_text"), f"{where}.self_help_text", errors)
        _check_sources(h, where, set(fs_map), errors)
        for link in h.get("links", []):
            if not str(link.get("url", "")).startswith("https://"):
                errors.append(f"{where}: Link muss mit https:// beginnen")

    # Build 8: Sonderfall-Hinweise, deren Quellen in die Vorbereitungsliste kommen
    for r in [*(rules.get("routing") or []), {**(rules.get("default") or {}), "id": "default"}]:
        ph = r.get("prep_hints")
        if ph is None:
            continue
        if not isinstance(ph, list):
            errors.append(f"rules.routing.{r.get('id')}.prep_hints: braucht eine Liste")
            continue
        for hid in ph:
            if hid not in hint_ids:
                errors.append(f"rules.routing.{r.get('id')}.prep_hints: unbekannter Hinweis '{hid}'")

    # Build 4: Ausstiege prüfen
    public_endings: set[str] = set()
    ending_ids: set[str] = set()
    for idx, e in enumerate(rules.get("endings") or []):
        eid = e.get("id", f"#{idx}")
        where = f"rules.endings.{eid}"
        if eid in ending_ids or eid in rule_ids:
            errors.append(f"{where}: id doppelt (auch nicht gleich einer Routing-Regel benennen)")
        ending_ids.add(eid)
        if "track" not in e:
            errors.append(f"{where}: 'track' muss explizit true oder false sein")
        refs = _walk_condition(e.get("when"), f"{where}.when", qmap, named, errors)
        if refs & private_q and e.get("track"):
            errors.append(f"{where}: nutzt private Frage ({', '.join(sorted(refs & private_q))}) → 'track: false' setzen, "
                          "sonst verrät das gesendete Ereignis die Antwort")
        if e.get("track"):
            public_endings.add(eid)
        _check_i18n(e.get("title"), f"{where}.title", errors)
        _check_i18n(e.get("text"), f"{where}.text", errors)
        for link in e.get("links", []):
            _resolve_offer_link(link, f"{where}.link", offers.get("offers") or {}, errors)
            if not str(link.get("url", "")).startswith("https://"):
                errors.append(f"{where}: Link muss mit https:// beginnen")
            _check_i18n(link.get("label"), f"{where}.link.label", errors)
        # Build 7: Ausstiege können passende Hinweise mitzeigen (nur bekannte Hinweis-IDs)
        for hid in e.get("hints") or []:
            if hid not in hint_ids:
                errors.append(f"{where}.hints: unbekannter Hinweis '{hid}'")

    # Build 7/8: Selbsthilfe-Ergebnis (privat) und Unter-18-Ergebnis – steuern nur die Anzeige
    for block_key in ("self_help", "under_18_result"):
        sh = rules.get(block_key)
        if sh is None:
            continue
        where = f"rules.{block_key}"
        if not isinstance(sh, dict) or "when" not in sh:
            errors.append(f"{where}: braucht 'when', 'title' und 'text'")
            continue
        _walk_condition(sh.get("when"), f"{where}.when", qmap, named, errors)
        _check_i18n(sh.get("title"), f"{where}.title", errors)
        _check_i18n(sh.get("text"), f"{where}.text", errors)
        for key in ("offers_title", "needs_help"):
            if key in sh:
                _check_i18n(sh.get(key), f"{where}.{key}", errors)
    for oid, off in (offers.get("offers") or {}).items():
        for key in ("open_to_all", "live"):  # Build 8: live
            if key in off and not isinstance(off[key], bool):
                errors.append(f"offers.{oid}.{key}: muss true oder false sein")

    # Build 4: optionales Logo (Pfad unter /static/, Datei muss existieren)
    # Build 4: Kontaktadresse ist optional (leer = Zeile ausgeblendet), wenn gesetzt muss sie plausibel sein
    email = str((offers.get("contact") or {}).get("email") or "").strip()
    if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        errors.append(f"offers.contact.email: '{email}' ist keine gültige Adresse (leer lassen zum Ausblenden)")
    logo = str((offers.get("branding") or {}).get("logo") or "").strip()
    if logo:
        if not logo.startswith("/static/") or ".." in logo:
            errors.append("offers.branding.logo: Pfad muss mit /static/ beginnen, z. B. /static/logo.svg")
        elif not (content_dir.parent / logo.lstrip("/")).is_file():
            errors.append(f"offers.branding.logo: Datei {logo} nicht gefunden (in den Ordner static/ legen)")

    # Build 4: Ressourcen ohne Link werden ausgeblendet; mit Link nur https://
    # Build 4: 'factsheet: <kennung>' übernimmt den Link aus factsheets.yaml (eine Pflegestelle,
    # kein Ersatzlink auf /angebot – fehlt der Factsheet-Link, wird der Eintrag ausgeblendet)
    for r in offers.get("resources") or []:
        _resolve_offer_link(r, f"offers.resources.{r.get('id')}", offers.get("offers") or {}, errors)
        fid = r.get("factsheet")
        if fid:
            if fid not in fs_map:
                errors.append(f"offers.resources.{r.get('id')}.factsheet: unbekanntes Factsheet '{fid}'")
            elif r.get("url"):
                errors.append(f"offers.resources.{r.get('id')}: entweder 'url' oder 'factsheet' angeben, nicht beides")
            else:
                r["url"] = fs_map[fid]["url"]
        url = str(r.get("url") or "")
        if url and not url.startswith("https://"):
            errors.append(f"offers.resources.{r.get('id')}: url muss leer sein oder mit https:// beginnen")

    if errors:
        raise ContentError("Fehler in den Inhaltsdateien:\n- " + "\n- ".join(errors))

    tracked: dict[str, set[str]] = {}
    for q in questions:
        if q.get("track"):
            tracked[q["id"]] = _bucket_values(q) if q["type"] == "number" else _option_values(q)

    return Content(
        questions=questions,
        intro=intro,
        offers=offers,
        rules=rules,
        factsheets=fs_map,
        tracked_values=tracked,
        public_hint_ids=public_hints,
        public_ending_ids=public_endings,
        rule_ids=rule_ids,
        question_ids=[q["id"] for q in questions],
    )


def main() -> int:
    try:
        content = validate()
    except ContentError as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"OK – {len(content.questions)} Fragen, {len(content.rule_ids) - 1} Routing-Regeln, "
          f"{len(content.rules.get('hints', []))} Hinweise ({len(content.public_hint_ids)} öffentlich), "
          f"{len(content.offer_ids)} Angebote.")
    print("Anonym gespeicherte Felder:", ", ".join(content.tracked_values))
    # Build 3: Hinweis, wenn die Zitat-Zählung in factsheets.yaml veraltet ist (kein Fehler)
    counts = factsheet_store.count_citations()
    stale = [e["id"] for e in factsheet_store.load() if int(e.get("zitiert", 0)) != counts.get(e["id"], 0)]
    linked = sum(1 for f in content.factsheets.values() if f["url"])
    print(f"Factsheets: {len(content.factsheets)}, davon {linked} mit Link.")
    if stale:
        print("Hinweis: Zitat-Zählung veraltet → python -m app.factsheets ausführen.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
