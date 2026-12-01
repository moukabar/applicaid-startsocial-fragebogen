#!/usr/bin/env bash
# ApplicAid Orientierung – lokaler Start (Build 1)
# Legt beim ersten Start .venv und .env an, prüft die Inhalte und startet den Server.
set -euo pipefail
cd "$(dirname "$0")"

PY=${PYTHON:-python3}
if ! "$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)'; then
  echo "Python 3.9 oder neuer wird benötigt (gefunden: $("$PY" --version 2>&1))." >&2
  exit 1
fi

if [ ! -d .venv ]; then
  echo "→ Lege virtuelle Umgebung .venv an …"
  "$PY" -m venv .venv
fi
# shellcheck disable=SC1091
source .venv/bin/activate
pip install -q --upgrade pip >/dev/null
pip install -q -r requirements.txt

if [ ! -f .env ]; then
  echo "→ Lege .env mit zufälligem ADMIN_TOKEN an …"
  TOKEN=$(python -c 'import secrets; print(secrets.token_urlsafe(24))')
  sed "s|^ADMIN_TOKEN=.*|ADMIN_TOKEN=${TOKEN}|" .env.example > .env
fi

python -m app.content

PORT=${PORT:-8000}
echo ""
echo "Fragebogen:        http://localhost:${PORT}"
echo "Einbettungs-Test:  http://localhost:${PORT}/embed-test"
echo "CSV-Export:        http://localhost:${PORT}/admin/export.csv?token=<ADMIN_TOKEN aus .env>"
echo "Beenden mit Ctrl+C"
echo ""
# --no-access-log: Build 1 – keine IP-Adressen in Logs
exec uvicorn app.main:app --host 127.0.0.1 --port "$PORT" --reload --reload-dir app --reload-dir content --reload-include '*.yaml' --no-access-log
