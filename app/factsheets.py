"""Factsheet-Liste (content/factsheets.yaml) – Build 3.

Quellenangaben in questions.yaml und rules.yaml verweisen per Kennung auf diese Liste
(`sources: [fachwechsel, ratgeber]`). Hat ein Factsheet einen direkten Link, wird die
Quellenangabe klickbar; ohne Link bleibt sie reiner Text (bewusst KEIN Ersatzlink).

Aufruf:  python -m app.factsheets
  → zählt, wie oft jedes Factsheet zitiert wird, sortiert die Liste danach
    (häufigste zuerst) und schreibt factsheets.yaml neu. Eingetragene Titel und
    Links bleiben erhalten. Danach steht oben, wo sich ein Link am meisten lohnt.
"""
from __future__ import annotations

import sys
from collections import Counter
from pathlib import Path
from typing import Any

import yaml

CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"
FILE_NAME = "factsheets.yaml"

HEADER = """\
# =============================================================================
# Factsheets – Quellen für Erklärtexte und Hinweise (Build 3)
#
# PFLEGE
# - url: direkter Link auf das Factsheet (z. B. Google-Drive-Link aus dem Wissensspeicher).
#   Leer lassen, wenn es keinen direkten Link gibt – dann bleibt die Quelle reiner Text.
#   Bitte KEINE Ersatzlinks (Ordner, applicaid.org/angebot).
# - zitiert: wird automatisch gezählt. Nach Änderungen an Quellenangaben ausführen:
#       python -m app.factsheets
#   Das sortiert die Liste neu (häufigste zuerst) und behält alle Links.
# - Neues Factsheet: Eintrag mit neuer id ergänzen, dann in questions.yaml oder
#   rules.yaml unter sources: [id] verwenden.
# =============================================================================

"""


def path(content_dir: Path = CONTENT_DIR) -> Path:
    return content_dir / FILE_NAME


def load(content_dir: Path = CONTENT_DIR) -> list[dict[str, Any]]:
    p = path(content_dir)
    if not p.exists():
        return []
    data = yaml.safe_load(p.read_text(encoding="utf-8")) or {}
    return list(data.get("factsheets") or [])


def count_citations(content_dir: Path = CONTENT_DIR) -> Counter:
    """Zählt alle `sources`-Verweise in questions.yaml (inkl. explain) und rules.yaml (hints)."""
    counts: Counter = Counter()

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                if key == "sources" and isinstance(value, list):
                    counts.update(str(v) for v in value)
                else:
                    walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    for name in ("questions.yaml", "rules.yaml"):
        walk(yaml.safe_load((content_dir / name).read_text(encoding="utf-8")))
    return counts


def _quote(text: str) -> str:
    return '"' + str(text).replace("\\", "\\\\").replace('"', '\\"') + '"'


def dump(entries: list[dict[str, Any]]) -> str:
    lines = [HEADER.rstrip("\n"), "", "factsheets:"]
    for e in entries:
        lines += [
            "",
            f"  - id: {e['id']}",
            f"    title: {_quote(e['title'])}",
            f"    zitiert: {int(e.get('zitiert', 0))}",
            f"    url: {_quote(e.get('url') or '')}",
        ]
    return "\n".join(lines) + "\n"


def refresh(content_dir: Path = CONTENT_DIR) -> list[dict[str, Any]]:
    """Zählt neu, sortiert (häufigste zuerst, dann Titel) und schreibt die Datei."""
    entries = load(content_dir)
    counts = count_citations(content_dir)
    for e in entries:
        e["zitiert"] = counts.get(e["id"], 0)
    entries.sort(key=lambda e: (-e["zitiert"], str(e["title"]).lower()))
    path(content_dir).write_text(dump(entries), encoding="utf-8")
    return entries


def main() -> int:
    known = {e["id"] for e in load()}
    unknown = sorted(set(count_citations()) - known)
    if unknown:
        print("Unbekannte Factsheet-Kennungen in sources: " + ", ".join(unknown), file=sys.stderr)
        print("→ in content/factsheets.yaml ergänzen und erneut ausführen.", file=sys.stderr)
        return 1
    entries = refresh()
    missing = [e for e in entries if not e.get("url")]
    print(f"{len(entries)} Factsheets, davon {len(missing)} ohne Link. Reihenfolge = Wichtigkeit:")
    for e in entries:
        mark = "✓ Link" if e.get("url") else "– fehlt"
        print(f"  {e['zitiert']:>3}×  {mark:7}  {e['title']}  [{e['id']}]")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
