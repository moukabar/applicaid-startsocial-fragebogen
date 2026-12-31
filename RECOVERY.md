# RECOVERY – wenn etwas nicht läuft

## Server startet nicht
| Meldung | Lösung |
|---|---|
| `Fehler in den Inhaltsdateien: …` | Die Meldung nennt Datei und Stelle. Häufig: Tippfehler in einem Optionswert, fehlende `de:`/`en:`-Übersetzung, falsche Einrückung (YAML: Leerzeichen, keine Tabs). Danach `python -m app.content`. |
| `Python 3.9 oder neuer wird benötigt` | Python über python.org oder `brew install python` installieren, dann `PYTHON=python3.12 bash start.sh` |
| `address already in use` | Läuft schon ein Server? Anderen Port nehmen: `PORT=8001 bash start.sh` |
| `ModuleNotFoundError` | `.venv` löschen und `bash start.sh` neu ausführen |

## Seite zeigt „konnte nicht geladen werden“
`/api/content` aufrufen. Ein Fehler dort kommt meist aus den YAML-Dateien, siehe oben.

## CSV-Export
- `503 Export deaktiviert`: `ADMIN_TOKEN` in `.env` fehlt oder ist kürzer als 16 Zeichen.
- `401`: Token falsch. Er steht in `.env` (Datei ist versteckt: im Finder Cmd+Shift+. drücken).

## Daten zurücksetzen (nur lokal)
Server stoppen und `data/usage.db` löschen. Beim nächsten Start wird sie leer neu angelegt.

## Auf den Stand von Build 1 zurück
Ist das Projekt in Git, holt `git checkout <commit>` den Stand zurück. Die Commit-Nachricht für Build 1 steht im Chat.
Sonst: Kopie des Ordners „Fragebogen Website“ aus der Time-Machine-Sicherung wiederherstellen.

## Railway (seit Build 3)
| Problem | Lösung |
|---|---|
| Deploy schlägt fehl / Healthcheck rot | Railway → Service → Deployments → Logs. Häufig: Fehler in den YAML-Dateien (Meldung im Log) oder Start Command nicht `python -m app.serve`. |
| Neue Version kaputt | Railway → Deployments → letzte funktionierende Version → „Redeploy“. Danach in git korrigieren und neu pushen. |
| Log-Warnung „Kein Railway-Volume angebunden“ | Volume mit Mount Path `/data` an den Service hängen. Bis dahin gehen die Daten bei jedem Deploy verloren. |
| Login-Abfrage nervt / soll weg | Variablen `BASIC_AUTH_USER` und `BASIC_AUTH_PASSWORD` löschen → Seite ist öffentlich. |
| Passwort vergessen | In Railway unter Variables nachsehen bzw. neu setzen. |
| `git push` wird abgelehnt (403) | Der Push läuft mit einem Konto ohne Zugriff aufs Repo: `gh auth login` mit deinem privaten Konto oder ein neuer Personal Access Token. |

## Ausstiege (seit Build 4)
| Problem | Lösung |
|---|---|
| Fragebogen endet unerwartet | In `content/rules.yaml` unter `endings` die Bedingung prüfen. „Antwort ändern“ führt zur letzten Frage zurück. |
| Logo wird nicht angezeigt | Datei in `static/` legen und in `content/offers.yaml` → `branding.logo` z. B. `/static/logo.svg` eintragen. `python -m app.content` meldet einen falschen Pfad. |

## Titel-Varianten (seit Build 5)
| Problem | Lösung |
|---|---|
| Frage zeigt den „falschen“ Titel | In `content/questions.yaml` bei der Frage unter `title_variants` die Reihenfolge prüfen: Die erste passende Variante gewinnt. |
| Rechenhilfe zeigt kein Master-Feld | Gewollt, wenn kein direkter Master geplant ist (`calculator_master_if`). Zum Testen bei „Planst du nach dem Bachelor einen Master?“ „Ja, direkt im Anschluss“ wählen. |
| CSV-Auswertung verrutscht | Seit Build 5 gibt es die Spalte `a_master_plan`. Auswertungen über Spaltennamen statt Spaltenbuchstaben aufbauen. |

## PDF und Logging (seit Build 6)
| Problem | Lösung |
|---|---|
| PDF-Button tut nichts (v. a. eingebettet auf Wix, iPhone) | Der Button ruft den Druckdialog des Browsers auf. Klemmt er im eingebetteten Fenster, Seite direkt öffnen (Railway-URL) und dort speichern. Teilen → Drucken → mit zwei Fingern aufziehen ergibt auf dem iPhone ein PDF. |
| Hinweise fehlen im PDF | Sie werden vor dem Druck automatisch aufgeklappt. Bei Cmd/Strg+P ebenfalls (Ereignis `beforeprint`). Notfalls die Hinweise vorher von Hand aufklappen. |
| CSV hat viel mehr Zeilen als früher | Gewollt: Jede angezeigte Frage trägt jetzt den Antwortstand. Für die Gesamtauswertung nur `complete`-Zeilen filtern. |
| Detailfragen fehlen | Bei „Weißt du schon sicher, dass du alle Voraussetzungen erfüllst?“ wurde „Ja“ gewählt. Bedingung `details_needed` in `content/rules.yaml`. |

## Alte Version nach Deploy (seit Build 8.1 behoben)
| Problem | Lösung |
|---|---|
| Nach einem Deploy ist noch der alte Stand zu sehen | Seit Build 8.1 prüft der Browser Seite und Skripte bei jedem Aufruf (`Cache-Control: no-cache`). Falls trotzdem: privates Fenster bzw. Cmd+Shift+R und in Railway prüfen, ob der neueste Deploy aktiv ist. |

## Selbsthilfe-Ergebnis und Zielgruppe (seit Build 7)
| Problem | Lösung |
|---|---|
| Jemand aus der Zielgruppe sieht das Selbsthilfe-Ergebnis | Liste der Zielgruppen-Werte in `content/rules.yaml → conditions.tg_member` prüfen; jeder Wert der Zielgruppen-Frage außer `none` muss dort stehen. |
| Workshop soll im Selbsthilfe-Ergebnis erscheinen | In `content/offers.yaml` beim Angebot `open_to_all: true` setzen, Server neu starten (Railway: neu deployen). |
| Hinweis im Selbsthilfe-Ergebnis verweist auf Beratung/Mentoring | Dem Hinweis in `rules.yaml` ein `self_help_text` (de/en) geben. |
| Eingabe nach Sprachwechsel weg | Entwürfe liegen in `state.drafts` (nur für die angezeigte Frage). Beim Wechsel zu einer anderen Frage werden sie bewusst verworfen. |

## Empfehlungen, Unter-18-Ergebnis, Optionen (seit Build 8)
| Problem | Lösung |
|---|---|
| Unter 18 sieht ein Live-Angebot (Beratung, Mentoring, Workshop) | Das Angebot hat in `content/offers.yaml` `live: false`; nur Angebote mit `live: false` erscheinen im Unter-18-Ergebnis. Bei Live-Angeboten das Feld entfernen. |
| Kleine Zeile „Bleiben danach Fragen offen?“ fehlt oder ist zu viel | An der Regel in `rules.yaml` `fallback_beratung: true` setzen bzw. entfernen. Nicht zusammen mit Beratung als Karte (die Inhaltsprüfung meldet das). |
| Vorbereitungsliste leer oder mit unpassenden Factsheets | `prep_factsheets` (feste Kennungen) und `prep_hints` (Hinweis-IDs, deren Quellen übernommen werden) an der Regel prüfen. Es erscheinen nur Factsheets mit `url`. |
| Antwortoption fehlt unerwartet | Option hat ein `show_if` in `questions.yaml` (z. B. „Abgeschickt“/„Auswahlgespräch“ nur mit konkretem Stipendium). |
| CSV zeigt kein `ended under_18` mehr | Gewollt: Unter 18 ist seit Build 8 ein normales Ergebnis (`complete`). Auswertung über die Altersgruppe `u18` in `a_age`. |

## Auswahlgespräch, weitere Karten, zentrale Links, Hover (seit Build 9)
| Problem | Lösung |
|---|---|
| Beim Auswahlgespräch kommen doch Detailfragen | `questions.yaml → requirements_known.show_if` und `rules.yaml → conditions.details_needed` prüfen (beide nennen `stage: interview`). |
| Dritte Karte fehlt oder ist doppelt | `also: [...]` an der Regel in `rules.yaml`. Die Inhaltsprüfung meldet unbekannte oder doppelte Angebote. |
| Wissensspeicher-Link ändern | Nur `offers.yaml → offers.wissensspeicher.url` ändern. Ressource und Ausstieg übernehmen ihn über `offer: wissensspeicher`. |
| Antwort wirkt nach dem Fragewechsel umrandet | Hover-Stil in `styles.css` (nur `hover: hover` + `pointer: fine`, Klasse `no-hover`) und `hoverGuard` in `app.js` prüfen. |

**Datensicherung:** Die CSV unter `/admin/export.csv?token=…` regelmäßig herunterladen, z. B. wöchentlich während der Testphase.

## Datenbankschema
Nur additiv ändern, also neue Spalten hinzufügen und nichts umbenennen oder löschen. Siehe `app/db.py`.
