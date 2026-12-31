# ApplicAid – Stipendien-Orientierung (Build 10)

Anonymer Orientierungs-Fragebogen (DE/EN) für Stipendieninteressierte. Am Ende steht eine Empfehlung für **Beratung**, **Mentoring** oder einen **Workshop**, dazu Hinweise zur eigenen Situation (z. B. Zweitstudium, Regelstudienzeit, Staatsangehörigkeit). Schwierige Fragen werden direkt erklärt. Die Inhalte stammen aus dem Stipendienratgeber und den Factsheets des Wissensspeichers.

Seit Build 3 läuft das Tool lokal **und** auf Railway (privates GitHub-Repo, Basic Auth für die Testphase). Anleitung: [Deployment](#deployment-privates-github--railway).

## Schnellstart (Mac)

```bash
cd ~/Desktop/"Fragebogen Website"
bash start.sh
```

Dann im Browser öffnen:

| Was | Adresse |
|---|---|
| Fragebogen | http://localhost:8000 |
| Englisch direkt | http://localhost:8000/?lang=en |
| Vorschau im Wix-iframe | http://localhost:8000/embed-test |
| CSV-Export der Nutzungsdaten | http://localhost:8000/admin/export.csv?token=… (Token steht in `.env`) |

Beim ersten Start legt `start.sh` Folgendes an:
- eine virtuelle Umgebung `.venv` mit den Abhängigkeiten
- eine `.env` mit zufälligem `ADMIN_TOKEN`
- die Datenbank `data/usage.db`

Voraussetzung ist Python 3.9 oder neuer (`python3 --version`).

Tests: `bash test.sh`. Die JS-Tests laufen nur, wenn Node.js installiert ist.

## Datenschutz – was wird gespeichert?

| | Gespeichert? |
|---|---|
| Name, E-Mail, IP-Adresse, User-Agent | **Nein** (Server läuft mit `--no-access-log`, keine Spalten dafür) |
| Cookies / localStorage | **Nein**. Eine Zufalls-ID pro Durchlauf liegt nur im Arbeitsspeicher der Seite. |
| Zielgruppe (Art. 9 DSGVO) und Aufenthaltsstatus | **Nein**. Die Antworten verlassen den Browser nie. Der Server lehnt sie ab, und Hinweise, die darauf beruhen, werden nicht gezählt. |
| Datum und **sekundengenauer Zeitstempel** (seit Build 2), Sprache, besuchte Fragen, Empfehlung, Klicks auf Angebote, Rückmeldung „geholfen“ / „brauche noch Hilfe“ (seit Build 3/4), Ausstieg „unter 18“ bzw. „Etwas anderes“ (seit Build 4) | Ja |
| Ob jemand zur Satzungs-Zielgruppe gehört (seit Build 7 Selbsthilfe-Ergebnis statt Ausstieg) | **Nein**. Die Empfehlung wird ohne Zielgruppe berechnet und für alle gleich gesendet; nur die Anzeige unterscheidet sich. In der CSV sind Selbsthilfe-Durchläufe nicht erkennbar. |
| Grobe Antworten (Bildungsphase, **Altersgruppe** statt Alter, Notenband, Anliegen …) | Ja, anonym. Seit Build 6 auch als **Zwischenstand** bei jeder angezeigten Frage und beim Ausstieg, also auch, wenn der Fragebogen nicht abgeschlossen wird |
| Erklärung aufgeklappt, „Zurück“ getippt, PDF gespeichert (seit Build 6) | Ja, anonym (nur welche Frage, keine Inhalte) |
| Inhalt des PDFs | **Nein**. Das PDF entsteht im Browser über den Druckdialog. |

**Hinweis zum Zeitstempel (Build 2):** Wer weiß, wann eine bestimmte Person den Fragebogen ausgefüllt hat, kann deren Zeilen in der CSV wiederfinden. Die CSV deshalb nur intern weitergeben. Falls nötig, lässt sich der Zeitstempel später auf Stunden runden.

Die Whitelist ergibt sich aus `track: true` in `content/questions.yaml` und wird **serverseitig** erzwungen. Die Inhaltsprüfung verhindert außerdem, dass eine öffentliche Hinweis- oder Regel-ID von einer privaten Frage abhängt. Sonst würde die gesendete ID die private Antwort verraten.

## Ablauf und Ausstiege (seit Build 4)
Reihenfolge: **Bildungsphase → Alter → Zielgruppe → restliche Fragen**. Alter und Zielgruppe sind Pflichtfragen. Die Zielgruppen-Frage nutzt seit Build 7 die neun Gruppen im Wortlaut der Vereinssatzung plus „Nichts davon trifft zu“; die Liste der Zielgruppen-Werte steht einmal in `rules.yaml → conditions.tg_member`. Der Fragebogen endet vorzeitig mit einem eigenen Hinweis, wenn:
- bei der Bildungsphase „Etwas anderes“ gewählt wird (`other_phase`),
- ~~die Person jünger als 18 ist~~ – seit Build 8 stattdessen **Unter-18-Ergebnis** (`rules.yaml → under_18_result`): alle Fragen, alle Hinweise (in der Fassung ohne Verweis auf Beratung/Mentoring), aber nur Angebote mit `live: false` in `offers.yaml` (derzeit der Wissensspeicher). Geloggt wird normal (`complete` mit Empfehlung, kein `ended` mehr). Unter 18 geht vor dem Selbsthilfe-Ergebnis,
- ~~keine Satzungs-Zielgruppe zutrifft~~ – seit Build 7 stattdessen **Selbsthilfe-Ergebnis** (`rules.yaml → self_help`): alle Fragen, alle Hinweise, Factsheets und Links, aber keine persönlichen Angebote. Angebote mit `open_to_all: true` in `offers.yaml` erscheinen dort trotzdem. Hinweise mit `self_help_text` zeigen dort eine Fassung ohne Verweis auf Beratung/Mentoring.

Ausstiegsseiten können seit Build 7 passende Hinweise mitzeigen (`hints: [...]` am Ausstieg; angezeigt werden nur die, deren Bedingung zutrifft).

Über „Antwort ändern“ kommt man zur Frage zurück. Die Texte stehen in `content/rules.yaml` unter `endings`.

**Voraussetzungen überspringen (seit Build 6):** Wer ein bestimmtes Stipendium im Blick hat, wird nach der Frist gefragt, ob die Voraussetzungen schon geprüft sind (`requirements_known`). Bei „Ja“ entfallen die neun Voraussetzungsfragen (Bedingung `details_needed` in `rules.yaml`), und auf der Ergebnisseite erscheint der Hinweis `requirements_skipped`. Sonderfälle, die nur aus diesen Fragen folgen (Zweitstudium, später Fachwechsel, ≤ 1 Semester, Teilzeit, Nicht-EU), lösen dann keine Beratungsempfehlung aus.

**Seit Build 7 außerdem:** verkürztes Mentoring bei Frist unter 6 Wochen (Regel `mentoring_short`), Aufenthaltsstatus mit Liste (`help_list`) und eigenem Hinweis bei „unsicher“ (`resident_unsure`), Fortschritt nur noch als Balken (läuft nicht rückwärts, außer bei „Zurück“), Datenschutz-Zeile unter Hinweisen entfernt, unbestätigte Eingaben überleben den Sprachwechsel.

**Empfehlungen seit Build 8 (weniger Last auf der Beratung):** Mentoring vor Workshop, wenn ein konkretes Stipendium feststeht. Bei Unklarheiten kein Mentoring. Sonderfälle sind aufgeteilt:
- `special_case_talk` (Zweitstudium, später Fachwechsel, ≤ 1 Semester) → Beratung + Wissensspeicher
- `special_case_research` (Nicht-EU, 35+, Teilzeit/berufsbegleitend, Promotion, Ausland) → Wissensspeicher + kleine Beratungs-Zeile

Neue Felder an Empfehlungsregeln:
- `fallback_beratung: true` blendet unter den Angebotskarten die dezente Zeile „Bleiben danach Fragen offen? Dann buche eine Beratung“ ein; „weitere Hilfe“ führt dann zur Beratung.
- `prep_factsheets: [kennung]` und `prep_hints: [hinweis-id]` füllen die Liste „Das hilft dir bei der Vorbereitung“. Aus `prep_hints` werden die Quellen der angezeigten Hinweise übernommen, sodass nur Factsheets zum Sonderfall in der Liste stehen.

Optionen können ein eigenes `show_if` haben (`visibleOptions` in `engine.js`): „Abgeschickt“ und „Auswahlgespräch“ gibt es nur mit konkretem Stipendium. Eine ausgeblendete Antwort wird beim Zurückgehen verworfen. Neues Angebot `wissensspeicher` (`open_to_all: true`, `live: false`); als Karte gezeigt, entfällt der gleichnamige Link unter „Zum Weiterlesen“.

**Seit Build 10:** Farben aus dem ApplicAid-Logo (`styles.css → :root`: Navy `#3a455b`, Orange `#f4772e`), Podcast-Link unter „Zum Weiterlesen“. Das Logo selbst ist bewusst nicht eingebunden, weil die einbettende Seite es zeigt (`offers.yaml → branding.logo` bleibt leer, die Option bleibt erhalten).

**Seit Build 9:**
- Wer zum Auswahlgespräch eingeladen ist, bekommt die Voraussetzungsfrage und die neun Detailfragen nicht mehr (Bedingungen in `questions.yaml → requirements_known.show_if` und `rules.yaml → conditions.details_needed`). Das Förderwerk hat die Voraussetzungen dann schon geprüft.
- Regeln können mit `also: [angebot]` weitere Karten unter „Außerdem sinnvoll“ zeigen. Beim Auswahlgespräch sind das Mentoring + Beratung + Workshop „Auswahlverfahren trainieren“. In der CSV stehen weiter nur Haupt- und Zusatzangebot; Klicks auf die weiteren Karten erscheinen als `cta`.
- Der Wissensspeicher-Link steht nur noch einmal: `offers.yaml → offers.wissensspeicher.url`. Die Ressource und der Ausstieg „Etwas anderes“ verweisen mit `offer: wissensspeicher` darauf (geht für jedes Angebot).
- Antwortknöpfe haben einen Hover-Rahmen nur noch mit echter Maus, und nach einem Fragewechsel erst wieder, wenn die Maus sich bewegt. Vorher wirkte der neue Knopf unter Maus oder Finger wie ausgewählt.
- Alle Texte sind von Robert freigegeben, es gibt keine `review: true`-Markierungen mehr. Neue Entwürfe bekommen sie wieder.

**Caching (seit Build 8.1):** `/api/` und `/admin/` werden nie zwischengespeichert (`no-store`). Die Seite und alle Dateien unter `/static/` muss der Browser bei jedem Aufruf kurz prüfen (`no-cache`, über ETag meist eine 304-Antwort ohne Download). So sehen alle nach einem Deploy sofort den neuen Stand.

**Ergebnis als PDF (seit Build 6):** Der Button öffnet den Druckdialog des Browsers („Als PDF sichern“). Das Drucklayout klappt alle Hinweise auf, schreibt Links aus, setzt das Datum oben hin und blendet Buttons aus.

**CSV-Ereignisse (Spalte `event`):** `start`, `step` (Frage angezeigt; seit Build 6 mit dem bisherigen Antwortstand in den `a_…`-Spalten), `complete` (Ergebnis), `cta` (Klick auf Angebot/Link; `pdf` = PDF gespeichert), `helped`, `needs_help`, `ended` (Grund in der Spalte `rule`, mit Antwortstand), `explain` (Erklärung zu einer Frage aufgeklappt, einmal pro Frage und Durchlauf), `back` („Zurück“ bzw. „Antworten ändern“, Spalte `step` = wo getippt wurde).

**Abbrüche auswerten:** Pro `run_id` die letzte Zeile nehmen. Ist das kein `complete` bzw. `ended`, zeigt `step` die Frage, bei der aufgehört wurde, und die `a_…`-Spalten den Antwortstand davor. Häufige `explain`- und `back`-Zeilen an einer Frage deuten auf eine unklare Stelle hin. Die Verweildauer ergibt sich aus der Spalte `ts`.

## Inhalte pflegen (ohne Programmieren)

Alle Texte und Regeln stehen in `content/`:

| Datei | Inhalt |
|---|---|
| `questions.yaml` | Fragen, Antwortoptionen, Erklärtexte („Was heißt das?“), Sichtbarkeitsregeln; seit Build 5 Fragetitel je nach früheren Antworten (`title_variants`) und Master-Feld der Rechenhilfe nur bei Bedarf (`calculator_master_if`) |
| `rules.yaml` | Empfehlungslogik (erste passende Regel gewinnt; seit Build 8 mit `fallback_beratung`, `prep_factsheets`, `prep_hints`, seit Build 9 `also`), Hinweise (alle passenden werden gezeigt), `self_help` und `under_18_result` (nur Anzeige) |
| `offers.yaml` | Beratung, Mentoring, Workshops, Wissensspeicher: Texte, Links, Disclaimer; `open_to_all` (auch im Selbsthilfe-Ergebnis), `live` (`false` = auch unter 18); Logo (`branding.logo`), Podcast-Link (`resources` → `podcast`), Kontaktzeile (`contact.email`, leer = ausgeblendet). Ressourcen können mit `factsheet: <kennung>` den Link aus `factsheets.yaml` übernehmen |
| `factsheets.yaml` | Quellen (Factsheets) mit optionalem direktem Link, sortiert nach Häufigkeit der Zitate |

**Factsheet-Links nachtragen:** In `content/factsheets.yaml` bei `url:` den direkten Link eintragen. Die Liste ist nach Wichtigkeit sortiert, oben stehen die am häufigsten zitierten Factsheets. Mit Link wird die Quellenangabe im Fragebogen klickbar, ohne Link bleibt sie Text. Nach Änderungen an Quellenangaben `python -m app.factsheets` ausführen: Der Befehl zählt neu, sortiert neu und behält alle Links.

Nach jeder Änderung `python -m app.content` ausführen, mit aktivierter `.venv` (`source .venv/bin/activate`). Der Befehl meldet verständlich, was nicht stimmt, zum Beispiel eine fehlende Übersetzung oder einen Tippfehler in einem Optionswert. Läuft `start.sh`, lädt der Server Änderungen automatisch neu.

**Titel je nach früheren Antworten (seit Build 5):** Unter `title_variants` stehen Paare aus `when` (Bedingung wie bei `show_if`) und `title`. Die erste passende Variante wird angezeigt, sonst der normale `title`. Beispiel: Regelstudienzeit-Frage (mit Master / nur Bachelor / jetziger Studiengang). Bedingungen dürfen nur auf frühere Fragen verweisen.

**CSV:** Jede anonym gezählte Frage hat eine eigene Spalte `a_<frage>`. Seit Build 5 kommt `a_master_plan` hinzu (vor `a_remaining_semesters`); dahinterliegende Spalten verschieben sich um eins.

Texte mit `review: true` sind fachlich noch zu prüfen. Mit `SHOW_REVIEW_MARKERS=true` in `.env` werden sie in der Oberfläche gelb markiert.

## Deployment (privates GitHub + Railway)

### 1. Repo im privaten GitHub-Konto anlegen
github.com/new → **Owner: dein Benutzername** (nicht die Organisation) → Name z. B. `applicaid-orientierung` → **Private** → *ohne* README/.gitignore/Lizenz → „Create repository“.

### 2. Erster Upload (Terminal)
```bash
cd ~/Desktop/"Fragebogen Website"
git init -b main
git config user.name "Robert Moukabary"
git config user.email "DEINE-PRIVATE@MAIL.DE"     # nur für dieses Repo
git add .
git status          # Kontrolle: KEINE .env, kein data/, keine .venv in der Liste
git commit -m "Build 3: Railway-Deployment, Basic Auth, Geholfen-Button, Factsheet-Links"
git remote add origin https://github.com/DEIN-BENUTZERNAME/applicaid-orientierung.git
git push -u origin main
```
Fragt git nach einem Passwort: GitHub akzeptiert kein Konto-Passwort. Nimm stattdessen `gh auth login` (GitHub CLI) oder einen Personal Access Token (GitHub → Settings → Developer settings → Fine-grained tokens, nur dieses Repo, Contents: Read and write).

### 3. Railway (Workspace „ApplicAid“, private Abrechnung)
1. Oben links prüfen, dass der **ApplicAid-Workspace** aktiv ist → **New Project → Deploy from GitHub repo**.
2. Railway-GitHub-App installieren bzw. anpassen: **dein persönliches Konto**, „Only select repositories“, nur dieses Repo.
3. Im Service unter **Settings**:
   - **Custom Start Command:** `python -m app.serve`
   - **Healthcheck Path:** `/healthz`
   - **Region:** EU (z. B. Amsterdam)
4. **Volume** anlegen (⌘K → „Volume“ oder Rechtsklick auf die Projektfläche), an den Service hängen, **Mount Path:** `/data`. Ohne Volume gehen die Nutzungsdaten bei jedem Deploy verloren (Warnung im Log).
5. **Variables:**
   | Name | Wert |
   |---|---|
   | `ADMIN_TOKEN` | langer Zufallswert (mind. 16 Zeichen) |
   | `BASIC_AUTH_USER` | z. B. `applicaid` |
   | `BASIC_AUTH_PASSWORD` | starkes Passwort |
   | `SHOW_REVIEW_MARKERS` | `true` während des Reviews, sonst `false` |
6. **Settings → Networking → Generate Domain** → du bekommst eine `…up.railway.app`-Adresse.

**Prüfen:** Adresse öffnen → Login-Abfrage erscheint · `…/healthz` zeigt `{"ok":true}` · CSV: `…/admin/export.csv?token=ADMIN_TOKEN`.

Zufallswerte erzeugen: `python3 -c "import secrets; print(secrets.token_urlsafe(24))"`

### Spätere Änderungen
```bash
git add . && git commit -m "Build N: …" && git push
```
Railway baut und deployt danach automatisch. Lokal testen geht weiter mit `bash start.sh`. Lokale und Live-Daten bleiben getrennt.

Hinweis: Railways frühere `railway.json`-Konfiguration ist abgekündigt. Start-Befehl, Healthcheck und Volume stehen deshalb in den Service-Settings und nicht in einer Datei. `Procfile` und `.python-version` liegen zusätzlich im Repo.

## Aufbau

```
app/main.py       FastAPI: Seiten, /api/content, /api/event, /admin/export.csv
app/content.py    lädt und prüft content/*.yaml (inkl. Datenschutzregeln)
app/db.py         SQLite lokal (data/) bzw. auf dem Railway-Volume
app/serve.py      Start auf Railway (liest PORT, keine Zugriffslogs)
app/factsheets.py Zitate zählen und factsheets.yaml sortieren
static/engine.js  Logik: Sichtbarkeit, Empfehlung, Hinweise, Tracking-Filter (Browser + Tests)
static/app.js     Oberfläche
tests/            pytest (API, Datenschutz, Inhalte) + node --test (Empfehlungslogik)
```
