// =============================================================================
// ApplicAid Orientierung – Oberfläche (Build 1)
// Alle Inhalte kommen aus /api/content (content/*.yaml). Antworten liegen nur im
// Arbeitsspeicher dieser Seite – kein Cookie, kein localStorage. An den Server gehen
// ausschließlich anonyme Ereignisse mit groben Kategorien (siehe engine.trackedAnswers).
// =============================================================================
import {
  isAnswered, resolve, nextQuestion, route, matchHints, trackedAnswers,
  publicHintIds, remainingSemesters, t,
} from "./engine.js";

const UI = {
  de: {
    loading: "Lädt …",
    loadError: "Der Fragebogen konnte nicht geladen werden. Bitte lade die Seite neu oder schreib uns an stipendienberatung@applicaid.org.",
    next: "Weiter", back: "Zurück", skip: "Überspringen", noAnswer: "Keine Angabe",
    questionOf: (i, n) => `Frage ${i} von ${n}`,
    explainFallback: "Was heißt das?", source: "Quelle", review: "Fachlich noch zu prüfen",
    private: "Bleibt auf deinem Gerät", multiHint: "Mehrfachauswahl möglich",
    numberInvalid: (min, max) => `Bitte gib eine Zahl zwischen ${min} und ${max} ein.`,
    calcTitle: "Rechenhilfe", calcRsz: "Regelstudienzeit deines Studiengangs (Semester)",
    calcCurrent: "Dein aktuelles Fachsemester", calcMaster: "Geplanter Master direkt danach (Semester, sonst 0)",
    calcResult: (n) => `Ergebnis: ${n} Semester`, calcApply: "Übernehmen", calcIncomplete: "Bitte die ersten beiden Felder ausfüllen.",
    resultTitle: "Unsere Empfehlung für dich", resultLead: "Auf Basis deiner Antworten passt das am besten:",
    alsoUseful: "Außerdem sinnvoll", hintsTitle: "Gut zu wissen",
    hintsLead: (n) => n === 1 ? "1 Hinweis zu deiner Situation – zum Aufklappen antippen." : `${n} Hinweise zu deiner Situation – zum Aufklappen antippen.`, resourcesTitle: "Zum Weiterlesen",
    privateHintNote: "Beruht auf Angaben, die dein Gerät nicht verlassen haben.",
    restart: "Neu starten", editAnswers: "Antworten ändern", contact: "Fragen? Schreib uns:",
    sources: (n) => (n === 1 ? "Quelle" : "Quellen"),
    helpedLead: "Hat dir die Orientierung schon gereicht?",
    helpedButton: "Das hat mir geholfen, keine weitere Hilfe benötigt.",
    helpedThanks: "Danke für deine Rückmeldung! Schön, dass wir dir weiterhelfen konnten. Du kannst jederzeit wiederkommen.",
  },
  en: {
    loading: "Loading …",
    loadError: "The questionnaire couldn't be loaded. Please reload the page or email stipendienberatung@applicaid.org.",
    next: "Next", back: "Back", skip: "Skip", noAnswer: "Prefer not to say",
    questionOf: (i, n) => `Question ${i} of ${n}`,
    explainFallback: "What does this mean?", source: "Source", review: "Needs expert review",
    private: "Stays on your device", multiHint: "Select all that apply",
    numberInvalid: (min, max) => `Please enter a number between ${min} and ${max}.`,
    calcTitle: "Calculator", calcRsz: "Standard length of your programme (semesters)",
    calcCurrent: "Your current semester", calcMaster: "Planned Master's directly afterwards (semesters, else 0)",
    calcResult: (n) => `Result: ${n} semesters`, calcApply: "Use this", calcIncomplete: "Please fill in the first two fields.",
    resultTitle: "Our recommendation for you", resultLead: "Based on your answers, this fits best:",
    alsoUseful: "Also useful", hintsTitle: "Good to know",
    hintsLead: (n) => n === 1 ? "1 pointer for your situation – tap to expand." : `${n} pointers for your situation – tap to expand.`, resourcesTitle: "Further reading",
    privateHintNote: "Based on information that never left your device.",
    restart: "Start over", editAnswers: "Change answers", contact: "Questions? Email us:",
    sources: (n) => (n === 1 ? "Source" : "Sources"),
    helpedLead: "Was this guidance enough for you?",
    helpedButton: "This helped – I don’t need any further support.",
    helpedThanks: "Thanks for letting us know! Glad we could help – you’re welcome back any time.",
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
  helped: false, // Build 3: „Das hat mir geholfen“ wurde in diesem Durchlauf geklickt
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
  document.documentElement.lang = state.lang;
  document.querySelectorAll(".lang button").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === state.lang));
  });
  $main.replaceChildren();
  if (state.screen === "intro") renderIntro();
  else if (state.screen === "question") renderQuestion();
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
  if (state.screen === "result") pct = 100;
  else if (state.screen === "question") {
    const { visible } = resolved();
    const idx = visible.findIndex((q) => q.id === state.currentId);
    pct = Math.round((idx / Math.max(visible.length, 1)) * 100);
  }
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
      send("step", { step: question.id });
    }
  }
  render();
}

function advance() {
  // Antworten auf inzwischen ausgeblendete Fragen verwerfen
  state.answers = resolved().answers;
  state.history.push(state.currentId);
  goTo(nextQuestion(state.content.questions, state.answers, state.currentId, named()));
}

function back() {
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
  const { visible } = resolved();
  const idx = visible.findIndex((x) => x.id === q.id);
  const L = state.lang;
  const optional = Boolean(q.optional);

  const card = el("section", { class: "card question", "aria-labelledby": "q-title" },
    el("p", { class: "counter" }, ui("questionOf", idx + 1, visible.length)),
    el("h2", { id: "q-title" }, t(q.title, L)),
    q.private ? el("p", { class: "badge badge-private" }, "🔒 ", ui("private")) : null,
    q.help ? el("p", { class: "help" }, t(q.help, L)) : null,
    q.explain ? renderExplain(q.explain) : null,
  );

  if (q.type === "single") card.append(renderSingle(q, optional));
  else if (q.type === "multi") card.append(renderMulti(q));
  else card.append(renderNumber(q, optional));

  $main.append(card);
}

function renderExplain(ex) {
  const L = state.lang;
  return el("details", { class: "explain" },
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

function renderSingle(q, optional) {
  const L = state.lang;
  const current = state.answers[q.id];
  const list = el("div", { class: "options", role: "group", "aria-labelledby": "q-title" });
  for (const o of q.options) {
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
  const selected = new Set(state.answers[q.id] || []);
  const list = el("div", { class: "options", role: "group", "aria-labelledby": "q-title" });
  const nextBtn = el("button", { type: "button", class: "btn btn-primary", onclick: () => {
    if (selected.size) state.answers[q.id] = Array.from(selected); else delete state.answers[q.id];
    advance();
  } });
  const updateNext = () => { nextBtn.textContent = selected.size ? `${ui("next")}\u00a0→` : ui("skip"); };
  for (const o of q.options) {
    const btn = el("button", {
      type: "button", class: "option option-multi", "aria-pressed": String(selected.has(o.value)),
    }, el("span", { class: "box", "aria-hidden": "true" }), el("span", {}, t(o.label, L)));
    btn.addEventListener("click", () => {
      if (selected.has(o.value)) selected.delete(o.value); else selected.add(o.value);
      btn.setAttribute("aria-pressed", String(selected.has(o.value)));
      updateNext();
    });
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
    value: typeof current === "number" ? String(current) : "", "aria-describedby": errorId,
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
  const field = el("div", { class: "number-field" }, input, el("span", { class: "unit" }, t(q.unit, L)));
  return el("div", {}, field, error, q.calculator ? renderCalculator(input) : null,
    optional ? skipLink(q, ui("noAnswer")) : null,
    navRow(el("button", { type: "button", class: "btn btn-primary", onclick: submit }, ui("next"), "\u00a0→")));
}

function renderCalculator(target) {
  const mk = (label, id) => el("label", { class: "calc-field", for: id }, el("span", {}, label),
    el("input", { type: "number", inputmode: "numeric", min: "0", max: "20", id }));
  const f1 = mk(ui("calcRsz"), "calc-rsz");
  const f2 = mk(ui("calcCurrent"), "calc-cur");
  const f3 = mk(ui("calcMaster"), "calc-ma");
  const out = el("p", { class: "calc-out", "aria-live": "polite" }, ui("calcIncomplete"));
  const apply = el("button", { type: "button", class: "btn btn-secondary", disabled: true }, ui("calcApply"));
  let value = null;
  const recalc = () => {
    value = remainingSemesters(f1.querySelector("input").value, f2.querySelector("input").value, f3.querySelector("input").value);
    out.textContent = value === null ? ui("calcIncomplete") : ui("calcResult", value);
    apply.disabled = value === null;
  };
  [f1, f2, f3].forEach((f) => f.querySelector("input").addEventListener("input", recalc));
  apply.addEventListener("click", () => { if (value !== null) { target.value = String(value); target.focus(); } });
  return el("details", { class: "calc" }, el("summary", {}, "🧮 ", ui("calcTitle")),
    el("div", { class: "calc-body" }, f1, f2, f3, out, apply));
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
  const section = el("section", { class: "result" },
    el("div", { class: "card" },
      el("h1", {}, ui("resultTitle")),
      el("p", { class: "lead" }, ui("resultLead")),
      offerCard(rec.primary, offers[rec.primary], true, t(rec.reason, L)),
      rec.secondary ? el("h3", { class: "also" }, ui("alsoUseful")) : null,
      rec.secondary ? offerCard(rec.secondary, offers[rec.secondary], false) : null,
      L === "en" && t(c.offers.contact.english_note, L) ? el("p", { class: "note" }, t(c.offers.contact.english_note, L)) : null,
    ),
  );

  if (hints.length) {
    section.append(el("div", { class: "card" },
      el("h2", {}, ui("hintsTitle")),
      el("p", { class: "help small" }, ui("hintsLead", hints.length)),
      el("div", { class: "hints" }, hints.map(renderHint)),
    ));
  }

  section.append(renderHelped());

  section.append(el("div", { class: "card" },
    el("h2", {}, ui("resourcesTitle")),
    el("ul", { class: "resources" }, (c.offers.resources || []).map((r) => el("li", {},
      el("a", { href: r.url, target: "_blank", rel: "noopener", onclick: () => send("cta", { cta: r.id }) }, t(r.title, L)),
      " – ", t(r.text, L)))),
    el("p", { class: "contact" }, ui("contact"), " ",
      el("a", { href: `mailto:${c.offers.contact.email}` }, c.offers.contact.email)),
    el("p", { class: "disclaimer" }, t(c.offers.disclaimer, L)),
    el("div", { class: "actions" },
      el("button", { type: "button", class: "btn btn-ghost", onclick: back }, "←\u00a0", ui("editAnswers")),
      el("div", { class: "spacer" }),
      el("button", { type: "button", class: "btn btn-secondary", onclick: restart }, ui("restart")),
    ),
  ));
  $main.append(section);
}

// Build 3: Effektivität messen – einmal pro Durchlauf, danach ersetzt ein Dank den Button
function renderHelped() {
  const box = el("div", { class: "card helped" });
  const thanks = () => box.replaceChildren(el("p", { class: "helped-thanks", role: "status" }, "✓\u00a0", ui("helpedThanks")));
  if (state.helped) {
    thanks();
  } else {
    box.append(
      el("p", { class: "helped-lead" }, ui("helpedLead")),
      el("button", {
        type: "button", class: "btn btn-secondary btn-helped",
        onclick: () => { state.helped = true; send("helped", { step: "result" }); thanks(); },
      }, ui("helpedButton")),
    );
  }
  return box;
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
function renderHint(h) {
  const L = state.lang;
  return el("details", { class: "hint" },
    el("summary", {}, el("span", { class: "hint-title" }, t(h.title, L)), reviewBadge(h)),
    el("div", { class: "hint-body" },
    rich(t(h.text, L)),
    h.links && h.links.length ? el("p", { class: "links" }, h.links.map((lk, i) => [
      i ? " · " : "", el("a", { href: lk.url, target: "_blank", rel: "noopener" }, t(lk.label, L), "\u00a0↗"),
    ])) : null,
    sourcesLine(h.sources),
    h.private ? el("p", { class: "source" }, "🔒 ", ui("privateHintNote")) : null,
    ),
  );
}

function restart() {
  state.answers = {};
  state.history = [];
  state.runId = newRunId();
  state.sentSteps = new Set();
  state.completed = false;
  state.helped = false;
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
    render();
  } catch (err) {
    $main.replaceChildren(el("p", { class: "error" }, UI[state.lang].loadError));
  }
}

init();
