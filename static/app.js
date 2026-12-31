// =============================================================================
// ApplicAid Orientierung – Oberfläche (Build 1)
// Alle Inhalte kommen aus /api/content (content/*.yaml). Antworten liegen nur im
// Arbeitsspeicher dieser Seite – kein Cookie, kein localStorage. An den Server gehen
// ausschließlich anonyme Ereignisse mit groben Kategorien (siehe engine.trackedAnswers).
// =============================================================================
import {
  isAnswered, resolve, nextQuestion, route, matchHints, trackedAnswers,
  publicHintIds, remainingSemesters, t, checkEnding, toggleMulti,
  questionTitle, calculatorShowsMaster, isSelfHelp, endingHints, visibleOptions, limitedMode,
} from "./engine.js";

const UI = {
  de: {
    loading: "Lädt …",
    loadError: "Der Fragebogen konnte nicht geladen werden. Bitte lade die Seite neu.",
    next: "Weiter", back: "Zurück", skip: "Überspringen", noAnswer: "Keine Angabe",
    explainFallback: "Was heißt das?", source: "Quelle", review: "Fachlich noch zu prüfen",
    private: "Bleibt auf deinem Gerät", multiHint: "Mehrfachauswahl möglich",
    numberInvalid: (min, max) => `Bitte gib eine Zahl zwischen ${min} und ${max} ein.`,
    calcTitle: "Rechenhilfe", calcRsz: "Regelstudienzeit deines Studiengangs (Semester)",
    calcCurrent: "Dein aktuelles Fachsemester", calcMaster: "Regelstudienzeit deines geplanten Masters (Semester)", // Build 5: Feld nur noch bei geplantem Master
    calcResult: (n) => `Ergebnis: ${n} Semester`, calcApply: "Übernehmen", calcIncomplete: "Bitte die ersten beiden Felder ausfüllen.",
    resultTitle: "Unsere Empfehlung für dich", resultLead: "Auf Basis deiner Antworten passt das am besten:",
    alsoUseful: "Außerdem sinnvoll", hintsTitle: "Gut zu wissen",
    hintsLead: (n) => n === 1 ? "1 Hinweis zu deiner Situation – zum Aufklappen antippen." : `${n} Hinweise zu deiner Situation – zum Aufklappen antippen.`, resourcesTitle: "Zum Weiterlesen",
    restart: "Neu starten", editAnswers: "Antworten ändern", contact: "Fragen? Schreib uns:",
    // Build 6: PDF über den Druckdialog des Browsers (nichts verlässt den Browser)
    // Build 8: Beratung als kleine Zeile und Vorbereitungsliste
    fallbackBeratung: "Bleiben danach Fragen offen?", fallbackBeratungLink: "Dann buche eine Beratung",
    prepTitle: "Das hilft dir bei der Vorbereitung:",
    savePdf: "Ergebnis als PDF speichern", savePdfHelp: "Im Druckfenster „Als PDF sichern“ bzw. „Als PDF speichern“ wählen.",
    printHeading: (d) => `ApplicAid – deine Stipendien-Orientierung vom ${d}`,
    sources: (n) => (n === 1 ? "Quelle" : "Quellen"),
    helpedLead: "Hat dir die Orientierung schon gereicht?",
    helpedButton: "Das hat mir geholfen, keine weitere Hilfe benötigt.",
    helpedThanks: "Danke für deine Rückmeldung! Schön, dass wir dir weiterhelfen konnten. Du kannst jederzeit wiederkommen.",
    needsHelpButton: "Ich brauche noch weitere Hilfe",
    needsHelpText: (title) => `Danke für deine Rückmeldung! Am besten passt für dich: ${title}.`,
    endedBack: "Antwort ändern",
  },
  en: {
    loading: "Loading …",
    loadError: "The questionnaire couldn't be loaded. Please reload the page.",
    next: "Next", back: "Back", skip: "Skip", noAnswer: "Prefer not to say",
    explainFallback: "What does this mean?", source: "Source", review: "Needs expert review",
    private: "Stays on your device", multiHint: "Select all that apply",
    numberInvalid: (min, max) => `Please enter a number between ${min} and ${max}.`,
    calcTitle: "Calculator", calcRsz: "Standard length of your programme (semesters)",
    calcCurrent: "Your current semester", calcMaster: "Standard length of your planned Master's (semesters)",
    calcResult: (n) => `Result: ${n} semesters`, calcApply: "Use this", calcIncomplete: "Please fill in the first two fields.",
    resultTitle: "Our recommendation for you", resultLead: "Based on your answers, this fits best:",
    alsoUseful: "Also useful", hintsTitle: "Good to know",
    hintsLead: (n) => n === 1 ? "1 pointer for your situation – tap to expand." : `${n} pointers for your situation – tap to expand.`, resourcesTitle: "Further reading",
    restart: "Start over", editAnswers: "Change answers", contact: "Questions? Email us:",
    fallbackBeratung: "Still have questions afterwards?", fallbackBeratungLink: "Then book a consultation",
    prepTitle: "These will help you prepare:",
    savePdf: "Save result as PDF", savePdfHelp: "In the print window, choose “Save as PDF”.",
    printHeading: (d) => `ApplicAid – your scholarship orientation from ${d}`,
    sources: (n) => (n === 1 ? "Source" : "Sources"),
    helpedLead: "Was this guidance enough for you?",
    helpedButton: "This helped – I don’t need any further support.",
    helpedThanks: "Thanks for letting us know! Glad we could help – you’re welcome back any time.",
    needsHelpButton: "I need more support",
    needsHelpText: (title) => `Thanks for letting us know! The best fit for you: ${title}.`,
    endedBack: "Change answer",
  },
};

const state = {
  content: null,
  lang: "de",
  screen: "intro", // "intro" | "question" | "result"
  currentId: null,
  history: [],
  answers: {},
  runId: newRunId(),
  sentSteps: new Set(),
  completed: false,
  feedback: null, // Build 3/4: "helped" | "needs_help" – einmal pro Durchlauf
  ending: null, // Build 4: aktiver Ausstieg (rules.endings)
  sentEndings: new Set(),
  sentExplains: new Set(), // Build 6: Erklärung pro Frage nur einmal zählen
  // Build 7: noch nicht bestätigte Eingaben der aktuellen Frage (überleben den Sprachwechsel, nichts wird gesendet)
  drafts: {}, draftFor: null,
  // Build 7: Fortschritt läuft nicht rückwärts, außer bei „Zurück“
  lastPct: 0, allowDecrease: false,
  embedded: false,
};

const $main = document.getElementById("main");
const $bar = document.querySelector(".progress-bar");

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------------------
function newRunId() {
  // Zufällige ID, nur im Arbeitsspeicher – verknüpft die Schritte EINES Durchlaufs.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function ui(key, ...args) {
  const v = UI[state.lang][key];
  return typeof v === "function" ? v(...args) : v;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, v);
  }
  // Build 3 (Bugfix): flat(Infinity) – sonst erscheinen verschachtelte Link-Listen als Text (",https://…")
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

/** Sicheres Mini-Markdown: Absätze, "- "-Listen, **fett**, [Text](https://…). Kein innerHTML. */
function rich(text) {
  const frag = document.createDocumentFragment();
  const blocks = String(text || "").trim().split(/\n\s*\n/);
  for (const block of blocks) {
    // Build 1: Text- und "- "-Zeilen im selben Block getrennt rendern (Einleitungssatz + Liste)
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    let para = [];
    let items = [];
    const flush = () => {
      if (para.length) frag.append(el("p", {}, inline(para.join(" "))));
      if (items.length) frag.append(el("ul", {}, items.map((l) => el("li", {}, inline(l)))));
      para = [];
      items = [];
    };
    for (const line of lines) {
      if (line.startsWith("- ")) {
        if (para.length) { frag.append(el("p", {}, inline(para.join(" ")))); para = []; }
        items.push(line.slice(2));
      } else {
        if (items.length) flush();
        para.push(line);
      }
    }
    flush();
  }
  return frag;
}

function inline(text) {
  const out = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(el("strong", {}, m[1]));
    else out.push(el("a", { href: m[3], target: "_blank", rel: "noopener" }, m[2]));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function reviewBadge(item) {
  return state.content.settings.show_review_markers && item && item.review
    ? el("span", { class: "badge badge-review" }, ui("review"))
    : null;
}

// Build 3: Quellenangabe aus Factsheet-Kennungen; Link nur, wenn ein direkter Link hinterlegt ist
function sourcesLine(ids) {
  if (!ids || !ids.length) return null;
  const all = state.content.factsheets || {};
  const items = ids.map((id, i) => {
    const fs = all[id];
    const label = `„${fs ? fs.title : id}“`;
    const node = fs && fs.url
      ? el("a", { href: fs.url, target: "_blank", rel: "noopener" }, label)
      : label;
    return [i ? ", " : "", node];
  });
  return el("p", { class: "source" }, `${ui("sources", ids.length)}: `, items);
}

function named() {
  return state.content.rules.conditions || {};
}

function resolved() {
  return resolve(state.content.questions, state.answers, named());
}

// ---------------------------------------------------------------------------
// Anonyme Nutzungsereignisse (blockieren nie die Oberfläche)
// ---------------------------------------------------------------------------
function send(event, extra = {}) {
  const body = JSON.stringify({
    run_id: state.runId, event, lang: state.lang, embedded: state.embedded, ...extra,
  });
  try {
    fetch("/api/event", {
      method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true,
    }).catch(() => {});
  } catch (_) { /* Tracking darf nie stören */ }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function render() {
  // Build 7: Entwürfe gehören zur angezeigten Frage – bei jedem Wechsel verwerfen, beim Sprachwechsel behalten
  const draftKey = state.screen === "question" ? state.currentId : null;
  if (draftKey !== state.draftFor) { state.drafts = {}; state.draftFor = draftKey; }
  document.documentElement.lang = state.lang;
  document.querySelectorAll(".lang button").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === state.lang));
  });
  $main.replaceChildren();
  if (state.screen === "intro") renderIntro();
  else if (state.screen === "question") renderQuestion();
  else if (state.screen === "ended") renderEnded();
  else renderResult();
  updateProgress();
  const heading = $main.querySelector("h1, h2");
  if (heading) {
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }
  $main.scrollTop = 0;
  window.scrollTo({ top: 0 });
}

function updateProgress() {
  let pct = 0;
  if (state.screen === "result" || state.screen === "ended") pct = 100;
  else if (state.screen === "question") {
    const { visible } = resolved();
    const idx = visible.findIndex((q) => q.id === state.currentId);
    pct = Math.round((idx / Math.max(visible.length, 1)) * 100);
  }
  // Build 7: Kommen durch eine Antwort Fragen dazu, bleibt der Balken stehen statt zurückzuspringen
  if (!state.allowDecrease) pct = Math.max(pct, state.lastPct);
  state.allowDecrease = false;
  state.lastPct = pct;
  $bar.style.width = `${pct}%`;
}

function renderIntro() {
  const intro = state.content.intro;
  $main.append(
    el("section", { class: "card intro" },
      el("h1", {}, t(intro.title, state.lang)),
      el("p", { class: "lead" }, t(intro.text, state.lang)),
      el("p", { class: "privacy" }, el("span", { class: "lock", "aria-hidden": "true" }, "🔒 "), t(intro.privacy, state.lang)),
      el("div", { class: "actions" },
        el("button", { type: "button", class: "btn btn-primary", onclick: start }, t(intro.start, state.lang)),
      ),
    ),
  );
}

function start() {
  send("start", { step: "intro" });
  state.history = [];
  goTo(nextQuestion(state.content.questions, state.answers, null, named()));
}

function goTo(question) {
  if (!question) {
    state.screen = "result";
    state.currentId = null;
  } else {
    state.screen = "question";
    state.currentId = question.id;
    if (!state.sentSteps.has(question.id)) {
      state.sentSteps.add(question.id);
      // Build 6: bisheriger anonymer Antwortstand mitsenden → Abbruchstellen in der CSV auswertbar
      send("step", { step: question.id, answers: currentTracked() });
    }
  }
  render();
}

function advance() {
  // Antworten auf inzwischen ausgeblendete Fragen verwerfen
  state.answers = resolved().answers;
  state.history.push(state.currentId);
  // Build 4: Ausstieg prüfen (z. B. unter 18, „Etwas anderes“, keine Satzungs-Zielgruppe)
  const ending = checkEnding(state.content.rules, state.answers);
  if (ending) {
    state.ending = ending;
    state.screen = "ended";
    // Nur öffentliche Ausstiege werden gezählt; track: false sendet nichts (private Frage)
    if (ending.track && !state.sentEndings.has(ending.id)) {
      state.sentEndings.add(ending.id);
      send("ended", { step: state.currentId, rule: ending.id, answers: currentTracked() }); // Build 6
    }
    render();
    return;
  }
  goTo(nextQuestion(state.content.questions, state.answers, state.currentId, named()));
}

// Build 6: anonymer Antwortstand (nur track: true, Zahlen als Bereich; private Fragen nie)
function currentTracked() {
  const tracked = trackedAnswers(state.content.questions, resolved().answers);
  return Object.keys(tracked).length ? tracked : undefined;
}

function back() {
  // Build 6: Zurück zählen – häufiges Zurück an einer Stelle deutet auf eine unklare Frage
  send("back", { step: state.screen === "result" ? "result" : state.currentId });
  state.allowDecrease = true; // Build 7: bei „Zurück“ darf der Balken zurückgehen
  state.ending = null; // Build 4: Ausstieg verlassen
  const prev = state.history.pop();
  if (prev === undefined) {
    state.screen = "intro";
    state.currentId = null;
    render();
    return;
  }
  const q = state.content.questions.find((x) => x.id === prev);
  state.screen = "question";
  state.currentId = q.id;
  render();
}

function renderQuestion() {
  const q = state.content.questions.find((x) => x.id === state.currentId);
  const { answers } = resolved();
  const L = state.lang;
  const optional = Boolean(q.optional);
  // Build 5: Titel kann von früheren Antworten abhängen (z. B. Regelstudienzeit mit/ohne Master)
  const title = questionTitle(q, answers, named());

  const card = el("section", { class: "card question", "aria-labelledby": "q-title" },
    // Build 7: kein „Frage x von y“ mehr – die Zahl ändert sich je nach Antworten (Team-Feedback)
    el("h2", { id: "q-title" }, t(title, L)),
    q.private ? el("p", { class: "badge badge-private" }, "🔒 ", ui("private")) : null,
    q.help ? el("p", { class: "help" }, t(q.help, L)) : null,
    // Build 7: Hilfetext als Liste (z. B. Aufenthaltsstatus)
    q.help_list ? el("ul", { class: "help help-list" }, q.help_list.map((x) => el("li", {}, t(x, L)))) : null,
    q.explain ? renderExplain(q.explain) : null,
  );

  if (q.type === "single") card.append(renderSingle(q, optional));
  else if (q.type === "multi") card.append(renderMulti(q));
  else card.append(renderNumber(q, optional));

  $main.append(card);
}

function renderExplain(ex) {
  const L = state.lang;
  // Build 6: Aufklappen einmal pro Frage und Durchlauf zählen (zeigt, wo Erklärungsbedarf ist)
  const qid = state.currentId;
  const ontoggle = (e) => {
    if (e.target.open && qid && !state.sentExplains.has(qid)) {
      state.sentExplains.add(qid);
      send("explain", { step: qid });
    }
  };
  return el("details", { class: "explain", ontoggle },
    el("summary", {}, t(ex.title, L) || ui("explainFallback"), reviewBadge(ex)),
    el("div", { class: "explain-body" },
      rich(t(ex.text, L)),
      sourcesLine(ex.sources),
    ),
  );
}

function navRow(...right) {
  return el("div", { class: "actions" },
    el("button", { type: "button", class: "btn btn-ghost", onclick: back }, "←\u00a0", ui("back")),
    el("div", { class: "spacer" }),
    ...right,
  );
}

// Build 1: "Überspringen/Keine Angabe" als eigener Link – passt auch auf schmale Handys
function skipLink(q, label) {
  return el("p", { class: "skip" }, el("button", {
    type: "button", class: "link-button", onclick: () => { delete state.answers[q.id]; advance(); },
  }, label));
}

// Build 9: Nach dem Fragewechsel liegt der neue Antwortknopf oft genau unter Maus/Finger und wirkte durch den
// Hover-Rahmen wie ausgewählt. Der Rahmen gilt erst wieder, wenn die Maus sich wirklich bewegt (> 3 px);
// auf Touch-Geräten gibt es ihn gar nicht (CSS: hover: hover und pointer: fine).
let lastPointer = null;
window.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") lastPointer = { x: e.clientX, y: e.clientY }; }, { passive: true });
function hoverGuard(list) {
  const start = lastPointer;
  const onMove = (e) => {
    if (e.pointerType !== "mouse") return;
    if (start && Math.abs(e.clientX - start.x) <= 3 && Math.abs(e.clientY - start.y) <= 3) return;
    list.classList.remove("no-hover");
    window.removeEventListener("pointermove", onMove);
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  return list;
}

function renderSingle(q, optional) {
  const L = state.lang;
  const current = state.answers[q.id];
  const list = hoverGuard(el("div", { class: "options no-hover", role: "group", "aria-labelledby": "q-title" }));
  // Build 8: nur Optionen, deren show_if passt (z. B. „Abgeschickt“ nur mit konkretem Stipendium)
  for (const o of visibleOptions(q, resolved().answers, named())) {
    const selected = String(current) === String(o.value);
    list.append(el("button", {
      type: "button", class: "option", "aria-pressed": String(selected),
      onclick: () => { state.answers[q.id] = String(o.value); advance(); },
    }, el("span", { class: "dot", "aria-hidden": "true" }), el("span", {}, t(o.label, L))));
  }
  const right = [];
  if (isAnswered(current)) right.push(el("button", { type: "button", class: "btn btn-primary", onclick: advance }, ui("next"), "\u00a0→"));
  return el("div", {}, list, optional ? skipLink(q, ui("skip")) : null, navRow(...right));
}

function renderMulti(q) {
  const L = state.lang;
  // Build 7: Entwurf vor bestätigter Antwort (Sprachwechsel vor „Weiter“ behält die Auswahl)
  let selected = new Set(state.drafts.multi || state.answers[q.id] || []);
  const list = hoverGuard(el("div", { class: "options no-hover", role: "group", "aria-labelledby": "q-title" }));
  const nextBtn = el("button", { type: "button", class: "btn btn-primary", onclick: () => {
    if (!selected.size && !q.optional) return; // Build 4: Pflichtfrage
    if (selected.size) state.answers[q.id] = Array.from(selected); else delete state.answers[q.id];
    advance();
  } });
  const buttons = [];
  const updateNext = () => {
    // Build 4: Pflicht-Mehrfachauswahl → „Weiter“ erst nach einer Auswahl
    if (q.optional) nextBtn.textContent = selected.size ? `${ui("next")}\u00a0→` : ui("skip");
    else nextBtn.textContent = `${ui("next")}\u00a0→`;
    nextBtn.disabled = !q.optional && !selected.size;
    buttons.forEach(([b, v]) => b.setAttribute("aria-pressed", String(selected.has(v))));
  };
  for (const o of visibleOptions(q, resolved().answers, named())) { // Build 8
    const btn = el("button", {
      type: "button", class: o.exclusive ? "option option-multi option-exclusive" : "option option-multi",
      "aria-pressed": String(selected.has(o.value)),
    }, el("span", { class: "box", "aria-hidden": "true" }), el("span", {}, t(o.label, L)));
    btn.addEventListener("click", () => {
      selected = toggleMulti(q, selected, o.value); // Build 4: exklusive Option („Nichts davon“)
      state.drafts.multi = Array.from(selected); // Build 7
      updateNext();
    });
    buttons.push([btn, o.value]);
    list.append(btn);
  }
  updateNext();
  return el("div", {}, el("p", { class: "help small" }, ui("multiHint")), list, navRow(nextBtn));
}

function renderNumber(q, optional) {
  const L = state.lang;
  const current = state.answers[q.id];
  const errorId = `err-${q.id}`;
  const input = el("input", {
    type: "number", inputmode: "numeric", min: q.min, max: q.max, step: "1", id: `in-${q.id}`,
    // Build 7: Entwurf (eingetippt, noch nicht bestätigt) hat Vorrang vor der gespeicherten Antwort
    value: state.drafts.number !== undefined ? state.drafts.number : (typeof current === "number" ? String(current) : ""),
    "aria-describedby": errorId,
    "aria-labelledby": "q-title",
  });
  const error = el("p", { class: "error", id: errorId, role: "alert" });
  const submit = () => {
    const raw = input.value.trim();
    const n = Number(raw);
    if (raw === "" || !Number.isInteger(n) || n < q.min || n > q.max) {
      error.textContent = ui("numberInvalid", q.min, q.max);
      input.focus();
      return;
    }
    state.answers[q.id] = n;
    advance();
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
  input.addEventListener("input", () => { state.drafts.number = input.value; }); // Build 7
  const field = el("div", { class: "number-field" }, input, el("span", { class: "unit" }, t(q.unit, L)));
  // Build 5: Master-Feld der Rechenhilfe nur, wenn ein direkt anschließender Master geplant ist
  const withMaster = calculatorShowsMaster(q, resolved().answers, named());
  return el("div", {}, field, error, q.calculator ? renderCalculator(input, withMaster) : null,
    optional ? skipLink(q, ui("noAnswer")) : null,
    navRow(el("button", { type: "button", class: "btn btn-primary", onclick: submit }, ui("next"), "\u00a0→")));
}

function renderCalculator(target, withMaster = true) {
  const mk = (label, id) => el("label", { class: "calc-field", for: id }, el("span", {}, label),
    el("input", { type: "number", inputmode: "numeric", min: "0", max: "20", id }));
  const f1 = mk(ui("calcRsz"), "calc-rsz");
  const f2 = mk(ui("calcCurrent"), "calc-cur");
  const f3 = mk(ui("calcMaster"), "calc-ma");
  const out = el("p", { class: "calc-out", "aria-live": "polite" }, ui("calcIncomplete"));
  const apply = el("button", { type: "button", class: "btn btn-secondary", disabled: true }, ui("calcApply"));
  let value = null;
  const recalc = () => {
    value = remainingSemesters(f1.querySelector("input").value, f2.querySelector("input").value,
      withMaster ? f3.querySelector("input").value : 0);
    out.textContent = value === null ? ui("calcIncomplete") : ui("calcResult", value);
    apply.disabled = value === null;
  };
  const fields = withMaster ? [f1, f2, f3] : [f1, f2];
  // Build 7: Felder und Auf/Zu-Zustand im Entwurf halten (Sprachwechsel)
  const saved = state.drafts.calc || {};
  const keys = ["rsz", "cur", "ma"];
  fields.forEach((f, i) => {
    const inp = f.querySelector("input");
    if (saved[keys[i]] !== undefined) inp.value = saved[keys[i]];
    inp.addEventListener("input", () => {
      state.drafts.calc = { ...(state.drafts.calc || {}), [keys[i]]: inp.value };
      recalc();
    });
  });
  apply.addEventListener("click", () => {
    if (value !== null) {
      target.value = String(value);
      state.drafts.number = target.value; // Build 7
      target.focus();
    }
  });
  const details = el("details", { class: "calc" }, el("summary", {}, "🧮 ", ui("calcTitle")),
    el("div", { class: "calc-body" }, ...fields, out, apply));
  if (saved.open) details.open = true;
  details.addEventListener("toggle", () => { state.drafts.calc = { ...(state.drafts.calc || {}), open: details.open }; });
  if (Object.keys(saved).some((k) => k !== "open")) recalc();
  return details;
}

function renderResult() {
  const L = state.lang;
  const c = state.content;
  const answers = resolved().answers;
  const rec = route(c.rules, answers);
  const hints = matchHints(c.rules, answers);

  if (!state.completed) {
    state.completed = true;
    send("complete", {
      step: "result", rule: rec.rule, primary: rec.primary, secondary: rec.secondary,
      hints: publicHintIds(hints), answers: trackedAnswers(c.questions, answers),
    });
  }

  const offers = c.offers.offers;
  // Build 7/8: eingeschränkte Ansicht (unter 18 oder Selbsthilfe) – nur die Anzeige ändert sich;
  // gesendet wurde oben dasselbe wie bei allen
  const limited = limitedMode(c.rules, answers);
  const selfHelp = !!limited; // Hinweise in der Fassung ohne Verweis auf Live-Angebote
  // Build 6: Kopfzeile nur im PDF/Druck (Datum, damit man später weiß, von wann das Ergebnis ist)
  const today = new Date().toLocaleDateString(L === "en" ? "en-GB" : "de-DE", { day: "numeric", month: "long", year: "numeric" });
  const section = el("section", { class: "result" },
    el("p", { class: "print-only print-heading" }, ui("printHeading", today)),
    limited ? renderLimited(rec, limited, hints) : el("div", { class: "card" },
      el("h1", {}, ui("resultTitle")),
      el("p", { class: "lead" }, ui("resultLead")),
      offerCard(rec.primary, offers[rec.primary], true, t(rec.reason, L)),
      prepList(prepIds(rec, hints)),
      rec.secondary ? el("h3", { class: "also" }, ui("alsoUseful")) : null,
      rec.secondary ? offerCard(rec.secondary, offers[rec.secondary], false) : null,
      // Build 9: weitere Angebote (z. B. Workshop Auswahlverfahren beim Auswahlgespräch)
      (rec.also || []).map((id) => offerCard(id, offers[id], false)),
      rec.fallbackBeratung ? fallbackLine() : null,
      L === "en" && t((c.offers.contact || {}).english_note, L) ? el("p", { class: "note" }, t(c.offers.contact.english_note, L)) : null,
    ),
  );

  if (hints.length) {
    section.append(el("div", { class: "card" },
      el("h2", {}, ui("hintsTitle")),
      el("p", { class: "help small no-print" }, ui("hintsLead", hints.length)), // Build 6: im PDF ohne „antippen“
      el("div", { class: "hints" }, hints.map((h) => renderHint(h, selfHelp))),
    ));
  }

  section.append(renderFeedback(rec, limited));

  section.append(el("div", { class: "card" },
    el("h2", {}, ui("resourcesTitle")),
    // Build 8: Wissensspeicher nicht doppelt, wenn er oben schon als Empfehlung steht
    el("ul", { class: "resources" }, (c.offers.resources || []).filter((r) => r.url)
      .filter((r) => !(r.id === "wissensspeicher" && shownOffers(rec, limited).includes("wissensspeicher"))).map((r) => el("li", {},
      el("a", { href: r.url, target: "_blank", rel: "noopener", onclick: () => send("cta", { cta: r.id }) }, t(r.title, L)),
      " – ", t(r.text, L)))),
    contactLine(c),
    el("p", { class: "disclaimer" }, t(c.offers.disclaimer, L)),
    // Build 6: PDF speichern
    el("div", { class: "pdf-box no-print" },
      el("button", { type: "button", class: "btn btn-secondary", onclick: savePdf }, "⬇\u00a0", ui("savePdf")),
      el("p", { class: "help small" }, ui("savePdfHelp")),
    ),
    el("div", { class: "actions" },
      el("button", { type: "button", class: "btn btn-ghost", onclick: back }, "←\u00a0", ui("editAnswers")),
      el("div", { class: "spacer" }),
      el("button", { type: "button", class: "btn btn-secondary", onclick: restart }, ui("restart")),
    ),
  ));
  $main.append(section);
}

// Build 8: Angebote, die in der Ansicht als Karte erscheinen
function shownOffers(rec, limited) {
  const offers = state.content.offers.offers;
  if (!limited) return [rec.primary, rec.secondary, ...(rec.also || [])].filter(Boolean); // Build 9: also
  return [rec.primary, rec.secondary, ...(rec.also || []), ...Object.keys(offers)]
    .filter((id, i, arr) => id && arr.indexOf(id) === i && limited.allows(offers[id]));
}

// Build 7/8: eingeschränkter Kopf – Selbsthilfe (Dank, Satzung, Multiplikator) oder unter 18 (Jugendschutz);
// nur Angebote, die die Ansicht erlaubt (open_to_all bzw. live: false), keine kleine Beratungs-Zeile
function renderLimited(rec, limited, hints) {
  const L = state.lang;
  const b = limited.block;
  const offers = state.content.offers.offers;
  const open = shownOffers(rec, limited);
  return el("div", { class: `card self-help limited-${limited.id}` },
    el("h1", {}, t(b.title, L), reviewBadge(b)),
    rich(t(b.text, L)),
    open.length ? el("h3", { class: "also" }, t(b.offers_title, L) || ui("alsoUseful")) : null,
    open.map((id, i) => offerCard(id, offers[id], i === 0, i === 0 && id === rec.primary ? t(rec.reason, L) : null)),
    prepList(prepIds(rec, hints)),
  );
}

// Build 8: kleine Zeile statt Karte – Beratung bleibt erreichbar, wird aber nicht aktiv empfohlen
function fallbackLine() {
  const L = state.lang;
  const b = state.content.offers.offers.beratung;
  return el("p", { class: "fallback-beratung" }, ui("fallbackBeratung"), " ",
    el("a", { href: b.url, target: "_blank", rel: "noopener", onclick: () => send("cta", { cta: "beratung" }) },
      ui("fallbackBeratungLink"), "\u00a0↗"));
}

// Build 8: feste Factsheets der Regel + Quellen der angezeigten Sonderfall-Hinweise (prep_hints), ohne Doppelte.
// Nur die Hinweise, die zum Sonderfall gehören – allgemeine Hinweise (Noten, Engagement …) bleiben außen vor.
function prepIds(rec, hints) {
  const ids = [...(rec.prep || [])];
  for (const h of hints) if ((rec.prepHints || []).includes(h.id)) for (const s of h.sources || []) ids.push(s);
  return ids.filter((id, i) => ids.indexOf(id) === i);
}

// Build 8: Vorbereitungsliste (Factsheets mit Link) bei Sonderfällen – „erst alle Informationen besorgen“
function prepList(ids) {
  const L = state.lang;
  const fs = state.content.factsheets || {};
  const items = (ids || []).map((id) => fs[id]).filter((f) => f && f.url);
  if (!items.length) return null;
  return el("div", { class: "prep" },
    el("p", { class: "prep-title" }, ui("prepTitle")),
    el("ul", {}, items.map((f) => el("li", {}, el("a", { href: f.url, target: "_blank", rel: "noopener" }, f.title, "\u00a0↗")))));
}

// Build 6: PDF über den Druckdialog – vorher alle Hinweise aufklappen (auch bei Cmd/Strg+P über beforeprint).
// Sie bleiben danach offen: Manche Browser (v. a. mobil) melden afterprint, bevor das PDF erzeugt ist.
// Kein Server, keine Bibliothek: die Antworten bleiben im Browser.
function expandForPrint() {
  $main.querySelectorAll("details.hint:not([open])").forEach((d) => { d.open = true; });
}
window.addEventListener("beforeprint", expandForPrint);

function savePdf() {
  send("cta", { step: "result", cta: "pdf" });
  expandForPrint();
  window.print();
}

// Build 3/4: Effektivität messen – „geholfen“ oder „brauche noch Hilfe“, einmal pro Durchlauf
function renderFeedback(rec, limited = null) {
  const L = state.lang;
  const box = el("div", { class: "card helped" });
  // Build 8: bei „Beratung als kleine Zeile“ führt „weitere Hilfe“ zur Beratung
  const helpId = !limited && rec.fallbackBeratung ? "beratung" : rec.primary;
  const offer = state.content.offers.offers[helpId];
  // Build 7: Selbsthilfe → „weitere Hilfe“ verweist auf den Wissensspeicher statt auf ein persönliches Angebot
  const kb = (state.content.offers.resources || []).find((r) => r.id === "wissensspeicher" && r.url);
  const show = () => {
    if (state.feedback === "helped") {
      box.replaceChildren(el("p", { class: "helped-thanks", role: "status" }, "✓ ", ui("helpedThanks")));
    } else if (limited && !limited.allows(offer)) {
      const sh = limited.block;
      box.replaceChildren(
        el("p", { class: "helped-lead", role: "status" }, t(sh.needs_help, L)),
        kb ? el("a", {
          class: "btn btn-primary", href: kb.url, target: "_blank", rel: "noopener",
          onclick: () => send("cta", { cta: kb.id }),
        }, t(kb.title, L), " ↗") : null,
      );
    } else {
      box.replaceChildren(
        el("p", { class: "helped-lead", role: "status" }, ui("needsHelpText", t(offer.title, L))),
        el("a", {
          class: "btn btn-primary", href: offer.url, target: "_blank", rel: "noopener",
          onclick: () => send("cta", { cta: helpId }),
        }, t(offer.cta, L), " ↗"),
      );
    }
  };
  if (state.feedback) {
    show();
  } else {
    const choose = (kind) => { state.feedback = kind; send(kind, { step: "result" }); show(); };
    box.append(
      el("p", { class: "helped-lead" }, ui("helpedLead")),
      el("div", { class: "feedback-buttons" },
        el("button", { type: "button", class: "btn btn-secondary btn-helped", onclick: () => choose("helped") }, ui("helpedButton")),
        el("button", { type: "button", class: "btn btn-secondary btn-helped", onclick: () => choose("needs_help") }, ui("needsHelpButton")),
      ),
    );
  }
  return box;
}

// Build 4: Kontaktzeile nur, wenn offers.yaml → contact.email gesetzt ist.
// Grund: Das Team will E-Mails vermeiden; leer = Zeile ausgeblendet.
function contactLine(c) {
  const email = ((c.offers.contact || {}).email || "").trim();
  if (!email) return null;
  return el("p", { class: "contact" }, ui("contact"), " ", el("a", { href: `mailto:${email}` }, email));
}

// Build 4: Ausstiegs-Seite (z. B. unter 18) – „Zurück“ erlaubt, die Antwort zu korrigieren
function renderEnded() {
  const L = state.lang;
  const e = state.ending;
  const c = state.content;
  $main.append(el("section", { class: "card ended" },
    el("h1", {}, t(e.title, L), reviewBadge(e)),
    rich(t(e.text, L)),
    e.links && e.links.length ? el("p", { class: "links" }, e.links.map((lk, i) => [
      i ? " " : "", el("a", { class: "btn btn-secondary", href: lk.url, target: "_blank", rel: "noopener" }, t(lk.label, L), " ↗"),
    ])) : null,
    // Build 7: passende Hinweise (z. B. Schulstipendien bei unter 18)
    (() => {
      const hs = endingHints(c.rules, e, resolved().answers);
      return hs.length ? el("div", { class: "hints ended-hints" }, hs.map(renderHint)) : null;
    })(),
    contactLine(c),
    el("div", { class: "actions" },
      el("button", { type: "button", class: "btn btn-ghost", onclick: back }, "← ", ui("endedBack")),
      el("div", { class: "spacer" }),
      el("button", { type: "button", class: "btn btn-secondary", onclick: restart }, ui("restart")),
    ),
  ));
}

function offerCard(id, offer, primary, reason) {
  const L = state.lang;
  return el("article", { class: primary ? "offer offer-primary" : "offer" },
    el(primary ? "h2" : "h3", {}, t(offer.title, L)),
    reason ? el("p", { class: "reason" }, reason) : null,
    el("p", {}, t(offer.summary, L)),
    offer.facts ? el("ul", { class: "facts" }, offer.facts.map((f) => el("li", {}, t(f, L)))) : null,
    el("a", {
      class: primary ? "btn btn-primary" : "btn btn-secondary", href: offer.url, target: "_blank", rel: "noopener",
      onclick: () => send("cta", { cta: id }),
    }, t(offer.cta, L), "\u00a0↗"),
  );
}

// Build 1: Hinweise aufklappbar – bei vielen Treffern bleibt die Ergebnisseite übersichtlich
// Build 7: keine Datenschutz-Zeile mehr unter Hinweisen aus privaten Fragen (Team-Feedback: Hinweis nur
// einmal auf der Startseite; das Schild an den zwei sensiblen Fragen bleibt)
function renderHint(h, selfHelp = false) {
  const L = state.lang;
  // Build 7: im Selbsthilfe-Ergebnis die Fassung ohne Verweis auf Beratung/Mentoring (falls vorhanden)
  const text = selfHelp && h.self_help_text ? h.self_help_text : h.text;
  return el("details", { class: "hint" },
    el("summary", {}, el("span", { class: "hint-title" }, t(h.title, L)), reviewBadge(h)),
    el("div", { class: "hint-body" },
    rich(t(text, L)),
    h.links && h.links.length ? el("p", { class: "links" }, h.links.map((lk, i) => [
      i ? " · " : "", el("a", { href: lk.url, target: "_blank", rel: "noopener" }, t(lk.label, L), "\u00a0↗"),
    ])) : null,
    sourcesLine(h.sources),
    ),
  );
}

function restart() {
  state.answers = {};
  state.history = [];
  state.runId = newRunId();
  state.sentSteps = new Set();
  state.completed = false;
  state.feedback = null;
  state.ending = null;
  state.sentEndings = new Set();
  state.sentExplains = new Set();
  state.lastPct = 0; // Build 7
  state.allowDecrease = true;
  state.screen = "intro";
  state.currentId = null;
  render();
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
function initialLang() {
  const param = new URLSearchParams(location.search).get("lang");
  if (param === "de" || param === "en") return param;
  return (navigator.language || "de").toLowerCase().startsWith("de") ? "de" : "en";
}

// Build 4: Logo statt Schriftzug, wenn in offers.yaml → branding.logo hinterlegt
function applyBranding() {
  const logo = ((state.content.offers || {}).branding || {}).logo;
  if (!logo) return;
  const brand = document.querySelector(".brand");
  brand.replaceChildren(el("img", { src: logo, alt: "ApplicAid", class: "brand-logo" }));
}

async function init() {
  state.lang = initialLang();
  const params = new URLSearchParams(location.search);
  try { state.embedded = window.self !== window.top || params.get("embed") === "1"; } catch (_) { state.embedded = true; }
  if (state.embedded) document.body.classList.add("embedded");
  document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => {
    state.lang = b.dataset.lang;
    render();
  }));
  try {
    const res = await fetch("/api/content", { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.content = await res.json();
    applyBranding();
    render();
  } catch (err) {
    $main.replaceChildren(el("p", { class: "error" }, UI[state.lang].loadError));
  }
}

init();
