// Build 1: Tests der Empfehlungslogik (static/engine.js) gegen die echten YAML-Inhalte.
// Start: node --test tests/   (Python mit PyYAML muss verfügbar sein, z. B. aktivierte .venv)
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  evalCond, resolve, nextQuestion, route, matchHints, trackedAnswers, publicHintIds, remainingSemesters, bucket,
  checkEnding, toggleMulti, questionTitle, calculatorShowsMaster, isSelfHelp, endingHints,
} from "../static/engine.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const python = process.env.PYTHON || "python3";
const content = JSON.parse(execFileSync(python, ["-c",
  "import json,sys; sys.path.insert(0,'.'); from app.content import validate; print(json.dumps(validate().public_json()))"],
  { cwd: root, encoding: "utf-8" }));
const { questions, rules } = content;
const named = rules.conditions;

function run(answers) {
  const clean = resolve(questions, answers, named).answers;
  const rec = route(rules, clean);
  const hints = matchHints(rules, clean).map((h) => h.id);
  return { clean, rec, hints };
}

const base = {
  phase: "bachelor", goal: "study_de", knows_scholarship: "yes_specific", which_scholarship: "bfw",
  stage: "preparing", deadline: "6w_6m", age: 21, citizenship: "de", prior_degree: "no",
  subject_change: "no", study_mode: "full_time", remaining_semesters: 5, grades: "good", engagement: "yes_regular",
};

test("konkretes Stipendium → Mentoring", () => {
  const { rec, hints } = run(base);
  assert.equal(rec.rule, "mentoring");
  assert.equal(rec.primary, "mentoring");
  assert.equal(rec.secondary, null);
  assert.ok(hints.includes("deutschlandstipendium"));
});

test("Frist > 6 Monate → Mentoring + Grundlagen-Workshop", () => {
  const { rec } = run({ ...base, deadline: "gt6m" });
  assert.deepEqual([rec.rule, rec.primary, rec.secondary], ["mentoring_early", "mentoring", "workshop_basics"]);
});

test("Frist < 6 Wochen → Hinweis Frist", () => {
  assert.ok(run({ ...base, deadline: "lt6w" }).hints.includes("deadline_soon"));
});

test("Auswahlgespräch → Auswahlverfahren-Workshop (+ Mentoring wenn Stipendium bekannt)", () => {
  let r = run({ ...base, stage: "interview" }).rec;
  assert.deepEqual([r.primary, r.secondary], ["workshop_selection", "mentoring"]);
  r = run({ ...base, knows_scholarship: "some_ideas", stage: "interview" }).rec;
  assert.deepEqual([r.primary, r.secondary], ["workshop_selection", "beratung"]);
});

test("Absage → Beratung + Hinweis", () => {
  const { rec, hints } = run({ ...base, stage: "rejected" });
  assert.equal(rec.primary, "beratung");
  assert.ok(hints.includes("rejected"));
});

test("Zweitstudium ist Sonderfall → Beratung (+ Mentoring), kein Deutschlandstipendium-Tipp doppelt", () => {
  const { rec, hints } = run({ ...base, prior_degree: "second" });
  assert.deepEqual([rec.rule, rec.primary, rec.secondary], ["special_case_known", "beratung", "mentoring"]);
  assert.ok(hints.includes("second_degree"));
  assert.ok(!hints.includes("deutschlandstipendium"));
});

test("Sonderfälle: später Fachwechsel, Promotion, Ausland, Alter 35+, Teilzeit, Nicht-EU, Abschlussphase", () => {
  const cases = [
    { subject_change: "late" }, { subject_change: "in_master" }, { goal: "abroad" }, { goal: "phd" },
    { age: 35 }, { study_mode: "part_time" }, { study_mode: "extra_occupational" },
    { citizenship: "non_eu", resident: "yes" }, { citizenship: "non_eu", resident: "no" }, { remaining_semesters: 1 },
  ];
  for (const c of cases) {
    const { rec } = run({ ...base, knows_scholarship: "no", ...c });
    assert.equal(rec.rule, "special_case", JSON.stringify(c));
    assert.equal(rec.primary, "beratung");
  }
});

test("Alter 34 ist kein Sonderfall, bekommt aber den Ü30-Hinweis", () => {
  const { rec, hints } = run({ ...base, age: 34 });
  assert.equal(rec.rule, "mentoring");
  assert.ok(hints.includes("age_30_plus"));
});

test("Schule ohne Plan → Grundlagen-Workshop + Schülerstipendien-Hinweis", () => {
  const { rec, hints, clean } = run({ phase: "school", goal: "study_de", knows_scholarship: "no", age: 17, citizenship: "de", grades: "good", engagement: "no" });
  assert.deepEqual([rec.rule, rec.primary, rec.secondary], ["early_school", "workshop_basics", "beratung"]);
  assert.ok(hints.includes("school_programs") && hints.includes("engagement_broad"));
  assert.ok(!("remaining_semesters" in clean));
});

test("Bei null starten → Workshop 101; Ziel klar, Stipendium offen → Beratung", () => {
  assert.equal(run({ ...base, knows_scholarship: "no", goal: "unsure" }).rec.rule, "start_from_scratch");
  const r = run({ ...base, knows_scholarship: "some_ideas", stage: "not_started" }).rec;
  assert.deepEqual([r.rule, r.primary, r.secondary], ["find_scholarship", "beratung", "workshop_basics"]);
});

test("Private Angaben: nur private Hinweise, nie im Tracking", () => {
  const answers = { ...base, citizenship: "non_eu", resident: "yes", target_group: ["first_gen", "careleaver"] };
  const { clean, hints } = run(answers);
  assert.ok(hints.includes("non_eu_resident") && !hints.includes("non_eu_international"));
  assert.ok(hints.includes("tg_any") && hints.includes("tg_first_gen") && hints.includes("tg_careleaver"));
  const all = matchHints(rules, clean);
  const pub = publicHintIds(all);
  assert.ok(!pub.some((h) => h.startsWith("tg_") || h.startsWith("non_eu")));
  const tracked = trackedAnswers(questions, clean);
  assert.ok(!("target_group" in tracked) && !("resident" in tracked));
  assert.equal(tracked.age, "18-24");
  assert.equal(tracked.remaining_semesters, "4-5");
});

// Build 7: „Ich habe ein Kind“ entfällt (Satzungs-Wortlaut); alle neun Satzungs-Gruppen lösen tg_any aus
test("Zielgruppen-Hinweis für jede Satzungs-Gruppe, nicht für „Nichts davon“", () => {
  for (const g of ["first_gen", "migration", "bipoc", "refugee", "low_income", "social_benefits", "health", "careleaver", "other_hurdles"]) {
    assert.ok(run({ ...base, target_group: [g] }).hints.includes("tg_any"), g);
  }
  assert.ok(!run({ ...base, target_group: ["none"] }).hints.includes("tg_any"));
  assert.ok(!rules.hints.some((h) => h.id === "tg_parent"));
});

test("Sichtbarkeit: abhängige Antworten verschwinden, wenn sich frühere Antworten ändern", () => {
  const changed = { ...base, knows_scholarship: "no" };
  const { answers: clean, visible } = resolve(questions, changed, named);
  for (const id of ["which_scholarship", "stage", "deadline"]) {
    assert.ok(!(id in clean), id);
    assert.ok(!visible.some((q) => q.id === id), id);
  }
  assert.equal(nextQuestion(questions, changed, "knows_scholarship", named).id, "citizenship");
  assert.equal(nextQuestion(questions, base, null, named).id, "phase");
  // Build 4: Ausschlussfragen stehen vorn
  assert.deepEqual(questions.slice(0, 3).map((q) => q.id), ["phase", "age", "target_group"]);
});

test("Bedingungen: unbeantwortet erfüllt keinen Vergleich, not kehrt um", () => {
  assert.equal(evalCond({ q: "age", gte: 30 }, {}), false);
  assert.equal(evalCond({ not: { q: "age", gte: 30 } }, {}), true);
  assert.equal(evalCond({ q: "age", answered: true }, { age: 0 }), true);
  assert.equal(evalCond({ q: "target_group", includes: "x" }, { target_group: [] }), false);
});

test("Rechenhilfe und Altersgruppen", () => {
  assert.equal(remainingSemesters(6, 6, 4), 5); // Beispiel aus dem Factsheet
  assert.equal(remainingSemesters(6, 1, 0), 6);
  assert.equal(remainingSemesters(6, 9, 0), 0);
  assert.equal(remainingSemesters("", 3, 0), null);
  const age = questions.find((q) => q.id === "age");
  assert.deepEqual([17, 18, 24, 25, 30, 35, 45, 80].map((a) => bucket(age, a)),
    ["u18", "18-24", "18-24", "25-29", "30-34", "35-44", "45+", "45+"]);
});

test("Zufallsdurchläufe: jede Antwortkombination führt zu gültiger Empfehlung", () => {
  const offers = new Set(Object.keys(content.offers.offers));
  const seenRules = new Set();
  let endedRuns = 0;
  // mulberry32: deterministischer, gut verteilter Zufall (reproduzierbare Tests)
  let seed = 42;
  const rnd = (n) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * n);
  };
  for (let i = 0; i < 20000; i++) {
    const answers = {};
    let q = nextQuestion(questions, answers, null, named);
    let guard = 0;
    while (q && guard++ < 50) {
      if (q.type === "single") {
        if (!(q.optional && rnd(5) === 0)) answers[q.id] = String(q.options[rnd(q.options.length)].value);
      } else if (q.type === "multi") {
        let pick = new Set();
        for (const o of q.options) if (rnd(4) === 0) pick = toggleMulti(q, pick, o.value);
        if (!pick.size && !q.optional) pick = new Set([q.options[rnd(q.options.length)].value]);
        if (pick.size) answers[q.id] = [...pick];
      } else if (!(q.optional && rnd(5) === 0)) {
        answers[q.id] = q.min + rnd(q.max - q.min + 1);
      }
      // Build 4: Ausstieg beendet den Durchlauf
      const clean0 = resolve(questions, answers, named).answers;
      if (checkEnding(rules, clean0)) { endedRuns++; q = null; break; }
      q = nextQuestion(questions, answers, q.id, named);
    }
    if (checkEnding(rules, resolve(questions, answers, named).answers)) continue;
    assert.ok(guard < 50, "Endlosschleife im Fragenablauf");
    const { rec, clean } = run(answers);
    assert.ok(offers.has(rec.primary));
    assert.ok(rec.secondary === null || offers.has(rec.secondary));
    assert.notEqual(rec.primary, rec.secondary);
    seenRules.add(rec.rule);
    const tracked = trackedAnswers(questions, clean);
    assert.ok(!("target_group" in tracked) && !("resident" in tracked));
  }
  assert.ok(endedRuns > 0 && endedRuns < 20000, "Ausstiege sollten vorkommen, aber nicht immer");
  const allRules = rules.routing.map((r) => r.id);
  for (const r of allRules) assert.ok(seenRules.has(r), `Regel nie erreicht: ${r}`);
});

// ---------------------------------------------------------------- Build 4
test("Ausstieg: „Etwas anderes“ und unter 18 (öffentlich gezählt)", () => {
  const e1 = checkEnding(rules, { phase: "other" });
  assert.equal(e1.id, "other_phase");
  assert.equal(e1.track, true);
  const e2 = checkEnding(rules, { phase: "bachelor", age: 17 });
  assert.equal(e2.id, "under_18");
  assert.equal(checkEnding(rules, { phase: "bachelor", age: 18 }), null);
  assert.equal(checkEnding(rules, { phase: "bachelor" }), null, "vor der Altersfrage kein Ausstieg");
});

// Build 7: kein Ausstieg mehr ohne Satzungs-Zielgruppe, sondern Selbsthilfe-Ergebnis; Logging identisch (L1)
test("Keine Satzungs-Zielgruppe → weiter bis zum Selbsthilfe-Ergebnis, gesendet wird dasselbe", () => {
  const base4 = { ...base, age: 25 };
  assert.equal(checkEnding(rules, { ...base4, target_group: ["none"] }), null, "kein Ausstieg mehr");
  assert.ok(!rules.endings.some((e) => e.id === "not_target_group"));
  assert.equal(isSelfHelp(rules, { ...base4, target_group: ["none"] }), true);
  assert.equal(isSelfHelp(rules, base4), false, "vor der Zielgruppen-Frage nicht");
  for (const g of ["first_gen", "migration", "bipoc", "refugee", "low_income", "social_benefits", "health", "careleaver", "other_hurdles"]) {
    assert.equal(isSelfHelp(rules, { ...base4, target_group: [g] }), false, g);
  }
  // Alle Fragen bleiben sichtbar
  const vis = (a) => resolve(questions, a, named).visible.map((q) => q.id);
  assert.deepEqual(vis({ ...base4, target_group: ["none"] }), vis({ ...base4, target_group: ["first_gen"] }));
  // Empfehlung, öffentliche Hinweise und gesendete Antworten unterscheiden sich nicht → Server erkennt nichts
  const a = run({ ...base4, target_group: ["none"] });
  const b = run({ ...base4, target_group: ["first_gen"] });
  assert.deepEqual(a.rec, b.rec);
  const pub = (r) => publicHintIds(matchHints(rules, r.clean));
  assert.deepEqual(pub(a), pub(b));
  assert.deepEqual(trackedAnswers(questions, a.clean), trackedAnswers(questions, b.clean));
});

test("Zielgruppe: Satzungs-Wortlaut, Pflichtfrage, „Nichts davon“ schließt andere aus", () => {
  const q = questions.find((x) => x.id === "target_group");
  assert.ok(!q.optional);
  // Build 7: genau die neun Satzungs-Gruppen + „Nichts davon trifft zu“
  assert.deepEqual(q.options.map((o) => o.value), ["first_gen", "migration", "bipoc", "refugee", "low_income",
    "social_benefits", "health", "careleaver", "other_hurdles", "none"]);
  assert.equal(q.options[0].label.de, "Personen aus einem nicht-akademischen Elternhaus");
  assert.equal(q.options.at(-1).label.de, "Nichts davon trifft zu");
  let sel = toggleMulti(q, new Set(), "first_gen");
  sel = toggleMulti(q, sel, "health");
  assert.deepEqual([...sel].sort(), ["first_gen", "health"]);
  sel = toggleMulti(q, sel, "none");
  assert.deepEqual([...sel], ["none"]);
  sel = toggleMulti(q, sel, "migration");
  assert.deepEqual([...sel], ["migration"]);
  assert.ok(!questions.find((x) => x.id === "age").optional, "Alter ist Pflicht (Jugendschutz)");
});

test("Förderung für Schule/Ausbildung: eigener Begründungstext", () => {
  const r1 = route(rules, { phase: "school", goal: "school_apprentice", knows_scholarship: "no" });
  assert.equal(r1.rule, "school_apprentice_support");
  assert.ok(!r1.reason.de.includes("so früh"));
  const r2 = route(rules, { phase: "apprenticeship", goal: "school_apprentice", knows_scholarship: "no" });
  assert.equal(r2.rule, "school_apprentice_support");
  const r3 = route(rules, { phase: "school", goal: "study_de", knows_scholarship: "no" });
  assert.equal(r3.rule, "early_school");
});

// Build 5: Master-Pläne steuern Titel und Rechenhilfe der Regelstudienzeit-Frage
test("Regelstudienzeit: Titel und Master-Feld je nach Phase und Master-Plänen", () => {
  const rs = questions.find((x) => x.id === "remaining_semesters");
  const vis = (a) => resolve(questions, a, named).visible.map((q) => q.id);
  // Master-Frage nur im Bachelor, vor der Regelstudienzeit
  const bach = vis({ ...base, phase: "bachelor" });
  assert.ok(bach.indexOf("master_plan") >= 0 && bach.indexOf("master_plan") < bach.indexOf("remaining_semesters"));
  assert.ok(!vis({ ...base, phase: "master" }).includes("master_plan"));
  assert.ok(!vis({ ...base, phase: "state_exam" }).includes("master_plan"));
  const title = (a) => questionTitle(rs, resolve(questions, a, named).answers, named).de;
  assert.match(title({ ...base, phase: "bachelor", master_plan: "direct" }), /inklusive des Masters/);
  for (const mp of ["later", "no", "unsure"]) {
    assert.match(title({ ...base, phase: "bachelor", master_plan: mp }), /dein Bachelor noch/);
  }
  assert.match(title({ ...base, phase: "master" }), /jetziger Studiengang/);
  assert.match(title({ ...base, phase: "state_exam" }), /jetziger Studiengang/);
  // Antwort aus dem Bachelor bleibt nach Phasenwechsel nicht hängen
  assert.match(title({ ...base, phase: "master", master_plan: "direct" }), /jetziger Studiengang/);
  const calc = (a) => calculatorShowsMaster(rs, resolve(questions, a, named).answers, named);
  assert.equal(calc({ ...base, phase: "bachelor", master_plan: "direct" }), true);
  assert.equal(calc({ ...base, phase: "bachelor", master_plan: "unsure" }), false);
  assert.equal(calc({ ...base, phase: "master" }), false);
  // ohne calculator_master_if wie bisher immer sichtbar
  assert.equal(calculatorShowsMaster({ calculator: true }, {}, named), true);
});

test("Hinweis „Master kann Zeitfenster verlängern“ nur bei unsicheren Master-Plänen und wenig Zeit", () => {
  const h = (a) => run(a).hints;
  assert.ok(h({ ...base, phase: "bachelor", master_plan: "unsure", remaining_semesters: 1 }).includes("master_extends_window"));
  assert.ok(h({ ...base, phase: "bachelor", master_plan: "unsure", remaining_semesters: 3 }).includes("master_extends_window"));
  assert.ok(!h({ ...base, phase: "bachelor", master_plan: "unsure", remaining_semesters: 4 }).includes("master_extends_window"));
  assert.ok(!h({ ...base, phase: "bachelor", master_plan: "direct", remaining_semesters: 1 }).includes("master_extends_window"));
  assert.ok(!h({ ...base, phase: "master", master_plan: "unsure", remaining_semesters: 1 }).includes("master_extends_window"));
  // anonym gezählt: master_plan steht in den übertragenen Antworten
  const sent = trackedAnswers(questions, run({ ...base, phase: "bachelor", master_plan: "later" }).clean);
  assert.equal(sent.master_plan, "later");
});

// Build 6: Voraussetzungen schon geprüft → Detailfragen entfallen, Empfehlung bleibt gültig
test("Voraussetzungen überspringen", () => {
  const detail = ["citizenship", "resident", "prior_degree", "subject_change", "study_mode", "master_plan",
    "remaining_semesters", "grades", "engagement"];
  const vis = (a) => resolve(questions, a, named).visible.map((q) => q.id);
  const known = { ...base, knows_scholarship: "yes_specific", which_scholarship: "bfw", citizenship: "non_eu" };
  // Frage nur mit bestimmtem Stipendium im Blick, direkt vor den Detailfragen
  const v0 = vis(known);
  assert.ok(v0.includes("requirements_known"));
  assert.equal(v0.indexOf("requirements_known") + 1, v0.indexOf("citizenship"));
  assert.ok(!vis({ ...base, knows_scholarship: "no" }).includes("requirements_known"));
  // „Ja“ → keine Detailfrage mehr sichtbar, vorhandene Detailantworten werden verworfen
  const skipped = { ...known, requirements_known: "yes", grades: "very_good", remaining_semesters: 1 };
  const v1 = vis(skipped);
  for (const d of detail) assert.ok(!v1.includes(d), d);
  const r = run(skipped);
  assert.equal(r.clean.grades, undefined);
  assert.ok(r.hints.includes("requirements_skipped"));
  assert.ok(r.rec.primary, "Empfehlung vorhanden");
  // „Nicht ganz sicher“ / „Nein“ → Detailfragen wie bisher
  for (const v of ["unsure", "no"]) {
    const vv = vis({ ...known, requirements_known: v });
    assert.ok(vv.includes("citizenship") && vv.includes("grades"), v);
    assert.ok(!run({ ...known, requirements_known: v }).hints.includes("requirements_skipped"));
  }
  // Sonderfall (Nicht-EU) führt ohne Überspringen zur Beratung, mit Überspringen nicht mehr
  assert.equal(run({ ...known, requirements_known: "unsure" }).rec.primary, "beratung");
  assert.equal(trackedAnswers(questions, r.clean).requirements_known, "yes");
});

// Build 7: knappe Frist, Aufenthaltsstatus „unsicher“, Hinweise auf der Ausstiegsseite
test("Frist unter 6 Wochen: Mentoring mit eigenem Text (verkürztes Mentoring)", () => {
  const known = { ...base, knows_scholarship: "yes_specific", stage: "not_started", deadline: "lt6w", requirements_known: "yes" };
  const r = run(known);
  assert.equal(r.rec.rule, "mentoring_short");
  assert.equal(r.rec.primary, "mentoring");
  assert.match(r.rec.reason.de, /knapp/);
  assert.equal(run({ ...known, deadline: "6w_6m" }).rec.rule, "mentoring");
  // Sonderfall geht weiterhin vor (Beratung)
  assert.equal(run({ ...known, requirements_known: "unsure", citizenship: "non_eu", resident: "no" }).rec.primary, "beratung");
});

test("Aufenthaltsstatus: „unsicher“ eigener Hinweis, „nein“ Hinweis für internationale Studierende", () => {
  const ne = { ...base, requirements_known: "unsure", citizenship: "non_eu" };
  const h = (resident) => run({ ...ne, resident }).hints;
  assert.ok(h("unsure").includes("resident_unsure") && !h("unsure").includes("non_eu_international"));
  assert.ok(h("no").includes("non_eu_international") && !h("no").includes("resident_unsure"));
  assert.ok(h("yes").includes("non_eu_resident"));
  const q = questions.find((x) => x.id === "resident");
  assert.match(q.title.de, /^Aufenthaltsstatus/);
  assert.equal(q.help_list.length, 3);
});

test("Ausstieg unter 18 zeigt passende Hinweise (Schule bzw. Ausbildung)", () => {
  const e = rules.endings.find((x) => x.id === "under_18");
  assert.deepEqual(endingHints(rules, e, { phase: "school", age: 16 }).map((x) => x.id), ["school_programs"]);
  assert.deepEqual(endingHints(rules, e, { phase: "apprenticeship", age: 17 }).map((x) => x.id), ["apprenticeship"]);
  assert.deepEqual(endingHints(rules, e, { phase: "bachelor", age: 17 }), []);
});

test("Selbsthilfe-Fassungen von Hinweisen verweisen nicht auf persönliche Angebote", () => {
  const withSh = rules.hints.filter((h) => h.self_help_text);
  assert.equal(withSh.length, 6);
  for (const h of withSh) {
    for (const L of ["de", "en"]) {
      assert.ok(h.self_help_text[L], `${h.id}.${L}`);
      assert.doesNotMatch(h.self_help_text[L], /\bBeratung|Mentoring|\bconsultation|\bmentoring/, `${h.id}.${L}`); // „Studienberatung“ der Hochschule ist ok
    }
  }
  // Jeder öffentliche Hinweis, der sonst auf Beratung/Mentoring verweist, hat eine Selbsthilfe-Fassung
  for (const h of rules.hints.filter((x) => !x.id.startsWith("tg_"))) {
    if (/Beratung|Mentoring/.test(h.text.de)) assert.ok(h.self_help_text, h.id);
  }
});
