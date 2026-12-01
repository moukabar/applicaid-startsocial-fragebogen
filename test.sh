#!/usr/bin/env bash
# ApplicAid Orientierung – alle Tests (Build 1)
set -euo pipefail
cd "$(dirname "$0")"
[ -d .venv ] && source .venv/bin/activate
pip install -q -r requirements-dev.txt
echo "== Inhalte prüfen";        python -m app.content
echo "== Python-Tests (API, Datenschutz)"; python -m pytest -q
if command -v node >/dev/null 2>&1; then
  echo "== JS-Tests (Empfehlungslogik)"; PYTHON=python node --test tests/engine.test.mjs
else
  echo "== JS-Tests übersprungen: Node.js nicht installiert (optional, z. B. 'brew install node')"
fi
