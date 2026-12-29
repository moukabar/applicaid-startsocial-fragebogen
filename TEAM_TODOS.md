# ApplicAid Orientierungs-Fragebogen – Team-ToDos

**Stand:** Build 7 (29.12.2026) · **Rückmeldung bitte an:** Robert · **bis:** [Datum]

Build 4 und 5 setzen euer Feedback um, soweit das ohne Zuarbeit ging (zuletzt: wer nicht zur Satzungs-Zielgruppe gehört, bekommt jetzt ein Selbsthilfe-Ergebnis statt eines Abbruchs; Zielgruppen-Frage im Satzungs-Wortlaut; verkürztes Mentoring bei knapper Frist; Aufenthaltsstatus klarer). Für die Punkte unten braucht es euch. Wo ein Entwurf steht: Passt er, reicht ein „ok“, sonst bitte die neue Formulierung schicken. Alles fließt in Build 8 ein.

---

## 1. Texte freigeben – Jugendschutz und Satzung

### 1.1 Ausstieg „unter 18“
Wer jünger als 18 ist, sieht statt der Empfehlung diesen Hinweis:

> **Schön, dass du dich schon jetzt informierst!**
> Aus Gründen des Jugendschutzes beraten wir nur Personen **ab 18 Jahren**.
> Du kannst aber gemeinsam mit deinen Eltern oder einer erwachsenen Vertrauensperson in die Beratung kommen. Buche dafür einfach einen Termin und bring die Person zum Gespräch mit.
>
> [Button: Beratungstermin finden]

- [ ] Formulierung freigeben oder ersetzen (das Review hatte angeboten, eine Formulierung zu liefern)
- Neu seit Build 7: Unter dem Text erscheinen passende Hinweise, z. B. „Schon in der Schule gibt es Stipendien“ (Phase Schule) bzw. der Hinweis zur Ausbildung.
- [ ] Stimmt das Angebot „gemeinsam mit den Eltern in die Beratung“ so?

### 1.2 Selbsthilfe-Ergebnis (ersetzt den Ausstieg „keine Zielgruppe laut Satzung“)
Wer bei der Zielgruppen-Frage „Nichts davon trifft zu“ wählt, beantwortet seit Build 7 alle Fragen und bekommt alle Hinweise, Factsheets und Links – aber keine persönlichen Angebote. Oben auf der Ergebnisseite steht:

> **Danke fürs Mitmachen!**
> Unten findest du Hinweise zu deiner Situation – dazu Factsheets und unseren Stipendienratgeber, die allen offenstehen.
> Unsere persönlichen Angebote wie Beratung und Mentoring richten sich laut Vereinssatzung an Menschen, die auf ihrem Bildungsweg besondere Hürden erleben – zum Beispiel als Erste in der Familie an der Hochschule, mit Fluchterfahrung oder mit wenig Geld.
> **Kennst du jemanden, für den das passt?** Dann erzähl gern von ApplicAid – das hilft uns sehr.

- [ ] Formulierung freigeben oder ersetzen
- [ ] Die Zielgruppen-Frage nutzt jetzt die neun Gruppen im Wortlaut der Satzung (von Robert geliefert). „Ich habe ein Kind“ ist entfallen und damit auch der Hinweis „Studieren mit Kind“. Soll der Hinweis über eine eigene Frage zurückkommen?
- [ ] Sechs Hinweise haben im Selbsthilfe-Ergebnis eine Fassung ohne Verweis auf Beratung/Mentoring (z. B. „Deine Frist ist bald“ ohne „melde dich zum Mentoring an“). Diese Fassungen stehen in `content/rules.yaml` unter `self_help_text` – bitte bei Gelegenheit mitlesen.

### 1.3 Ausstieg „Etwas anderes“ (Bildungsphase)
> **Danke für dein Interesse!**
> Für deine Situation haben wir leider kein passendes Angebot: Unsere Beratung, unser Mentoring und unsere Workshops sind auf Schule, Ausbildung, Studium und Promotion ausgerichtet.
> Allgemeine Informationen rund um Stipendien findest du in unserem Wissensspeicher. Bist du dir unsicher, ob deine Situation nicht doch passt? Dann buche gern einen Beratungstermin.
>
> [Buttons: Zum Wissensspeicher · Beratungstermin finden]

- [ ] Formulierung freigeben oder ersetzen (neu seit Build 7: Satz und Button zur Beratung)

---

## 2. Mentoring-Team
- [ ] **Dauer des Mentorings:** 5 oder 6 Wochen? Der Fragebogen nennt derzeit an fünf Stellen „ca. 6 Wochen“:
  - in der Erklärung zur Fristfrage,
  - im Kasten zum Mentoring,
  - im Hinweis „Deine Frist ist bald“,
  - in der Antwortoption „in weniger als 6 Wochen“,
  - in der Empfehlungsregel bei Fristen über 6 Monaten.
- [ ] **Fristfrage prüfen:** „Wann endet die Bewerbungsfrist?“ mit den Antworten „weniger als 6 Wochen“, „6 Wochen bis 6 Monate“, „mehr als 6 Monate“ und „weiß ich nicht“. Wie geht ihr mit knappen Fristen um?
- [ ] **Neu seit Build 7 – verkürztes Mentoring:** Bei konkretem Stipendium und Frist unter 6 Wochen bleibt Mentoring die Empfehlung, aber mit diesem Text. Stimmt das so, und was kann ein verkürztes Mentoring tatsächlich leisten?
  > Deine Frist ist knapp – ein Mentoring lohnt sich trotzdem. Eine Mentor:in, die genau dieses Stipendium bekommen hat, konzentriert sich mit dir in der verbleibenden Zeit auf das Wichtigste: dein Motivationsschreiben und deinen Lebenslauf. Melde dich am besten sofort an.
- [ ] Für später notiert: In Connect entfällt der Hinweis zur Dauer, weil die Mentoring-Dauer dort individuell ist.

---

## 3. Fachliche Prüfung (Beratungsteam)
Diese Aussagen stammen aus den Factsheets, sind aber noch nicht gegengeprüft. Bitte je Punkt „stimmt“ oder die Korrektur angeben.

- [ ] **Altersgrenzen:**
  - Konrad-Adenauer-Stiftung: 35 Jahre bei Förderbeginn
  - Hans-Böckler-Stiftung: 45 Jahre bei Ausbildungsbeginn
  - Villigst: Sonderantrag ab 35
  - B-First: höchstens 30
  - Aufstiegsstipendium für Berufserfahrene, BAföG bis 45
- [ ] **Hanns-Seidel-Stiftung:** Die Factsheets widersprechen sich. „Grundlegende Informationen“ nennt eine Altersgrenze von 32 Jahren, „Förderung für Personen über 30“ sagt „Keine Angabe“. Was gilt?
- [ ] **Fachwechsel:**
  - Stiftung der deutschen Wirtschaft: keine Förderung nach Wechsel nach mehr als 2 Semestern
  - Friedrich-Ebert- und Friedrich-Naumann-Stiftung: nach dem 3. Semester
  - Studienstiftung, Cusanuswerk, Rosa-Luxemburg-, Hans-Böckler-Stiftung: ab dem 4. Semester bzw. im Master
  - Ausnahmen bei „unabweisbarem Grund“ (§ 7 Abs. 3 BAföG) bei Studienstiftung und Cusanuswerk
- [ ] **Neu seit Build 5 – Master und Regelstudienzeit:**
  - Gilt ein **zweiter Master** als Zweitstudium? Der Fragebogen sagt derzeit nur: „Dein **erster** Master, der auf dem Bachelor aufbaut, ist kein Zweitstudium.“
  - Zählt ein Master, der **nicht direkt** an den Bachelor anschließt (z. B. nach einem Jahr Arbeit), bei der Regelstudienzeit mit? Derzeit behandeln wir „Ja, aber nicht direkt“ wie „ohne Master“.
  - Neuer Hinweis für Bachelor-Studierende, die noch nicht wissen, ob sie einen Master machen, und höchstens 3 Semester übrig haben – passt der Text?
    > **Ein Master kann dein Zeitfenster verlängern**
    > Entscheidest du dich für einen Master direkt nach dem Bachelor, zählen seine Semester bei der Regelstudienzeit mit. Dann bist du oft wieder im Zeitfenster, das die meisten Förderwerke verlangen (meist 2–5 Semester). Wenn du unsicher bist, besprich das in der Beratung.
- [ ] **Neu seit Build 6 – Voraussetzungen überspringen:** Wer ein bestimmtes Stipendium im Blick hat und „Ich weiß sicher, dass ich alle Voraussetzungen erfülle“ wählt, überspringt die Fragen zu Staatsangehörigkeit, Vorstudium, Fachwechsel, Studienform, Regelstudienzeit, Noten und Engagement.
  - Ist es okay, dass dann auch Sonderfälle (z. B. Zweitstudium, Nicht-EU) nicht mehr zur **Beratung** führen, sondern je nach Stand zu Mentoring oder Workshop?
  - Passt der Hinweis auf der Ergebnisseite?
    > **Du hast die Voraussetzungen übersprungen**
    > Weil du die Voraussetzungen deines Stipendiums schon geprüft hast, fehlen hier Hinweise etwa zu Regelstudienzeit, Zweitstudium oder Staatsangehörigkeit. Bist du dir doch unsicher? Der Große Stipendienratgeber erklärt, worauf Förderwerke achten – oder du gehst zurück und beantwortest die Fragen.
- [ ] **Neu seit Build 7 – Aufenthaltsstatus „Bin mir nicht sicher“:** bekommt einen eigenen Hinweis statt des Hinweises für internationale Studierende. Passt der Text?
  > **Kläre, ob du als Bildungsinländer:in giltst**
  > Davon hängt ab, wo du dich bewerben kannst: Bildungsinländer:innen stehen die Begabtenförderungswerke schon im Bachelor offen, sonst fördern die meisten erst ab dem Master. Kläre deinen Status am besten in der Beratung oder beim International Office deiner Hochschule.
- [ ] **Neuer Begründungstext** bei „Förderung in Schule oder Ausbildung“: „Auch für die Schulzeit und die Ausbildung gibt es Stipendien und Förderprogramme. Im Workshop ‚Stipendien 101‘ lernst du, wie du passende findest – und in der Beratung schauen wir gemeinsam auf deine Situation.“ Passt das, und berät ApplicAid zu Schul- und Ausbildungsstipendien?
- [ ] **Mit echten Fällen testen:** 3–5 typische Fälle aus euren Beratungen durchklicken. Stimmt die Empfehlung jeweils?
- [ ] Optional: die englischen Texte gegenlesen (URL mit `?lang=en`), auch den neuen Einleitungstext

---

## 4. Kommunikation / Design
- [ ] **Logo** als SVG (bevorzugt) oder PNG mit transparentem Hintergrund. Es ersetzt oben links den Schriftzug „ApplicAid“.
- [ ] **Link zum ApplicAid-Podcast** für „Zum Weiterlesen“. Bis der Link da ist, wird der Eintrag nicht angezeigt.

---

## 5. Robert
- [x] **Factsheet-Links** in `content/factsheets.yaml` eingetragen (26 von 26). Bitte prüfen, dass alle Drive-Freigaben auf „Jeder mit dem Link – Betrachter“ stehen.
- [ ] **Workshops für Nicht-Zielgruppen:** klären, ob Workshops (z. B. „Stipendien 101“) auch Menschen außerhalb der Satzungs-Zielgruppen offenstehen. Falls ja, in `content/offers.yaml` beim Workshop `open_to_all: true` eintragen – dann erscheint er im Selbsthilfe-Ergebnis unter „Das steht dir offen“ (kein neuer Build nötig).
- [ ] **Datenschutz:** das Konzept mit der Datenschutz-Ansprechperson abstimmen und die Datenschutzerklärung auf applicaid.org ergänzen. Stand des Konzepts:
  - keine Cookies, keine IP-Adressen,
  - Zielgruppe und Aufenthaltsstatus bleiben im Browser,
  - sekundengenauer Zeitstempel,
  - **neu seit Build 6:** Die groben, anonymen Antworten werden auch als **Zwischenstand** gespeichert, also auch, wenn jemand den Fragebogen nicht abschließt. Außerdem wird anonym gezählt, wenn jemand eine Erklärung aufklappt, „Zurück“ tippt oder das Ergebnis als PDF speichert. Das PDF selbst entsteht nur im Browser.
  - **neu seit Build 7:** Wer nicht zur Satzungs-Zielgruppe gehört, wird genauso geloggt wie alle anderen. Der Server kann diese Durchläufe nicht unterscheiden (es wird keine Zielgruppen-Angabe und keine Markierung gesendet). Der Datenschutzhinweis steht nur noch auf der Startseite und als kleines Schild an den Fragen zu Zielgruppe und Aufenthaltsstatus.
- [ ] **Ausgangswerte für Meilenstein 1.3** im Dezember erheben: Vorbereitungszeit pro Beratung und Beratungstermine pro Monat.
- [ ] **Testzugang** (URL und Login) ans Beratungsteam geben, wenn die Testphase startet.
- [ ] Nach dem Logo: **Demo-Screenshots und Folien** aktualisieren, falls sie weiter genutzt werden.

---

## 6. Robert – Ausweitung des Berater:innen-Pools
Unabhängig vom Fragebogen, aber eng verbunden: Mehr Empfehlungen zur Beratung brauchen mehr Berater:innen.

- [ ] **Aufruf an eine warme Zielgruppe:** bestehende Mentor:innen, Bekanntenkreis usw.
- [ ] **DSGVO für eine mögliche Warteliste** abstimmen (gleich mit der Datenschutz-Ansprechperson aus Punkt 5 klären).
- [ ] **Mit dem Connect-Team:** technische Voraussetzungen für Berater:innen außerhalb des Kernteams klären – Onboarding, Zugang zu KI-Tools, Umgang mit No-Shows (Enforcement) usw.
- [ ] **Mit dem Connect-Team:** klären, ob ein **Kalender-Sync** sinnvoll ist, um No-Shows zu vermeiden.
