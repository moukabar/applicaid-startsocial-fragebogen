"""Start für Railway (Build 3).

Railway gibt den Port über die Umgebungsvariable PORT vor. Dieser Einstieg liest ihn
selbst, damit der Start-Befehl ohne Shell-Variablen auskommt:
    python -m app.serve
Zugriffsprotokolle (mit IP-Adressen) sind bewusst abgeschaltet.
"""
from __future__ import annotations

import os

import uvicorn


def main() -> None:
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "8000")),
        access_log=False,  # Build 1/3: keine IP-Adressen in Logs
        proxy_headers=False,
    )


if __name__ == "__main__":
    main()
