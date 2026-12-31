// =============================================================================
// ApplicAid Orientierung – Logik (Build 1)
// Reine Funktionen ohne DOM: Sichtbarkeit, Empfehlung, Hinweise, Tracking-Filter.
// Wird im Browser UND in den Tests (node --test) genutzt.
// =============================================================================

/** Ist eine Antwort vorhanden? (leere Mehrfachauswahl zählt als unbeantwortet) */
export function isAnswered(value) {
  if (value === undefined || value === null || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/**
 * Wertet eine Bedingung aus (siehe Kopf von content/questions.yaml).
 * Unbeantwortete Fragen erfüllen keinen Vergleich – "not" kehrt das um.
 */
export function evalCond(cond, answers, named = {}, depth = 0) {
  if (depth > 20) throw new Error("Bedingung zu tief verschachtelt");
  if (!cond) return true;
  if (cond.all) return cond.all.every((c) => evalCond(c, answers, named, depth + 1));
  if (cond.any) return cond.any.some((c) => evalCond(c, answers, named, depth + 1));
  if (cond.not) return !evalCond(cond.not, answers, named, depth + 1);
  if (cond.ref) {
    if (!(cond.ref in named)) throw new Error(`Unbekannte Bedingung: ${cond.ref}`);
    return evalCond(named[cond.ref], answers, named, depth + 1);
  }
  const value = answers[cond.q];
  const has = isAnswered(value);
  if ("answered" in cond && has !== Boolean(cond.answered)) return false;
  const compares = ["in", "includes", "gte", "lte"].some((k) => k in cond);
  if (!compares) return true; // nur "answered" geprüft
  if (!has) return false;
  if ("in" in cond) {
    if (Array.isArray(value)) return false;
    if (!cond.in.map(String).includes(String(value))) return false;
  }
  if ("includes" in cond) {
    if (!Array.isArray(value) || !value.map(String).includes(String(cond.includes))) return false;
  }
  if ("gte" in cond) {
    if (typeof value !== "number" || !(value >= cond.gte)) return false;
  }
  if ("lte" in cond) {
    if (typeof value !== "number" || !(value <= cond.lte)) return false;
  }
  return true;
}

/**
 * Entfernt Antworten auf Fragen, die (nach Änderung früherer Antworten) nicht mehr
 * sichtbar sind, und liefert die bereinigten Antworten + Liste sichtbarer Fragen.
 */
export function resolve(questions, answers, named = {}) {
  const clean = {};
  const visible = [];
  for (const q of questions) {
    if (evalCond(q.show_if, clean, named)) {
      visible.push(q);
      let a = answers[q.id];
      // Build 8: Antworten auf inzwischen ausgeblendete Optionen verwerfen (Option mit show_if)
      if (isAnswered(a) && q.options && q.options.some((o) => o.show_if)) {
        const ok = new Set(visibleOptions(q, clean, named).map((o) => String(o.value)));
        a = Array.isArray(a) ? a.filter((v) => ok.has(String(v))) : (ok.has(String(a)) ? a : undefined);
      }
      if (isAnswered(a)) clean[q.id] = a;
    }
  }
  return { answers: clean, visible };
}

/**
 * Build 8: Optionen einer Frage, deren show_if (falls vorhanden) zu den früheren Antworten passt.
 * Grund: „Abgeschickt“ und „Zum Auswahlgespräch eingeladen“ gibt es nur mit konkretem Stipendium.
 */
export function visibleOptions(question, answers, named = {}) {
  return (question.options || []).filter((o) => !o.show_if || evalCond(o.show_if, answers, named));
}

/** Nächste sichtbare Frage nach `currentId` (oder erste, wenn currentId null). */
export function nextQuestion(questions, answers, currentId, named = {}) {
  const { visible } = resolve(questions, answers, named);
  if (currentId === null) return visible[0] || null;
  const idx = visible.findIndex((q) => q.id === currentId);
  return idx >= 0 ? visible[idx + 1] || null : null;
}

/** Empfehlung: erste passende Routing-Regel, sonst default. */
export function route(rules, answers) {
  const named = rules.conditions || {};
  for (const r of rules.routing || []) {
    if (evalCond(r.when, answers, named)) {
      return recOf(r.id, r);
    }
  }
  return recOf("default", rules.default);
}

// Build 8: Empfehlung samt kleiner Beratungs-Zeile und Vorbereitungs-Factsheets (nur Anzeige)
function recOf(id, r) {
  return {
    rule: id, primary: r.primary, secondary: r.secondary || null, reason: r.reason,
    fallbackBeratung: r.fallback_beratung === true, prep: r.prep_factsheets || [],
    prepHints: r.prep_hints || [],
    also: r.also || [], // Build 9: weitere Karten unter „Auch hilfreich“ (nur Anzeige, nicht gesendet)
  };
}

/**
 * Build 4: Ausstieg prüfen – erster passender Eintrag aus rules.endings oder null.
 * Wird nach jeder Antwort mit den bereinigten Antworten aufgerufen.
 */
export function checkEnding(rules, answers) {
  const named = rules.conditions || {};
  for (const e of rules.endings || []) {
    if (evalCond(e.when, answers, named)) return e;
  }
  return null;
}

/** Build 4: Mehrfachauswahl mit exklusiver Option („Nichts davon“) umschalten. */
export function toggleMulti(question, selected, value) {
  const next = new Set(selected);
  const opt = (question.options || []).find((o) => String(o.value) === String(value));
  if (next.has(value)) {
    next.delete(value);
    return next;
  }
  if (opt && opt.exclusive) return new Set([value]);
  for (const o of question.options || []) if (o.exclusive) next.delete(o.value);
  next.add(value);
  return next;
}

/** Alle passenden Hinweise in YAML-Reihenfolge. */
export function matchHints(rules, answers) {
  const named = rules.conditions || {};
  return (rules.hints || []).filter((h) => evalCond(h.when, answers, named));
}

/**
 * Build 7: Selbsthilfe-Ergebnis? (keine Satzungs-Zielgruppe angegeben)
 * PRIVAT: Ergebnis nur für die Anzeige verwenden – nie senden.
 */
/**
 * Build 8: Eingeschränkte Ergebnisansicht – unter 18 (öffentlich: Altersgruppe) oder Selbsthilfe (privat).
 * Unter 18 geht vor. Gibt {id, block, allows(offer)} oder null. Nur für die Anzeige – gesendet wird dasselbe.
 */
export function limitedMode(rules, answers) {
  const named = rules.conditions || {};
  const u = rules.under_18_result;
  if (u && evalCond(u.when, answers, named)) {
    return { id: "under_18", block: u, allows: (o) => !!o && o.live === false };
  }
  if (isSelfHelp(rules, answers)) {
    return { id: "self_help", block: rules.self_help, allows: (o) => !!o && o.open_to_all === true };
  }
  return null;
}

export function isSelfHelp(rules, answers) {
  if (!rules.self_help) return false;
  return evalCond(rules.self_help.when, answers, rules.conditions || {});
}

/** Build 7: Hinweise für eine Ausstiegsseite – nur die gelisteten, deren Bedingung zutrifft, in Listen-Reihenfolge. */
export function endingHints(rules, ending, answers) {
  const matched = new Map(matchHints(rules, answers).map((h) => [h.id, h]));
  return (ending.hints || []).map((id) => matched.get(id)).filter(Boolean);
}

/** Zahl → Gruppe (z. B. Alter 27 → "25-29"). */
export function bucket(question, value) {
  if (typeof value !== "number") return null;
  for (const b of question.track_buckets || []) {
    if (value <= b.max) return String(b.value);
  }
  return null;
}

/**
 * Nur das, was gespeichert werden darf: getrackte, sichtbare, beantwortete Fragen,
 * Zahlen nur als Gruppe. Private Fragen (track: false) werden NIE übernommen.
 */
export function trackedAnswers(questions, answers) {
  const out = {};
  for (const q of questions) {
    if (!q.track || q.private) continue;
    const v = answers[q.id];
    if (!isAnswered(v)) continue;
    if (q.type === "number") {
      const b = bucket(q, v);
      if (b !== null) out[q.id] = b;
    } else if (q.type === "single") {
      out[q.id] = String(v);
    }
  }
  return out;
}

/** Öffentliche Hinweis-IDs (private werden nie gesendet). */
export function publicHintIds(hints) {
  return hints.filter((h) => !h.private).map((h) => h.id);
}

/**
 * Rechenhilfe Regelstudienzeit: verbleibende Semester inkl. aktuellem Semester
 * plus geplanter konsekutiver Master. Beispiel: RSZ 6, im 6. Semester, Master 4 → 5.
 */
export function remainingSemesters(standardDuration, currentSemester, plannedMaster = 0) {
  const rsz = Number(standardDuration);
  const cur = Number(currentSemester);
  const ma = Number(plannedMaster) || 0;
  if (!Number.isFinite(rsz) || !Number.isFinite(cur) || rsz <= 0 || cur <= 0) return null;
  return Math.max(0, rsz - cur + 1) + Math.max(0, ma);
}

/**
 * Build 5: Fragetitel je nach früheren Antworten (title_variants: [{when, title}]).
 * Erste passende Variante gewinnt, sonst der normale Titel. Ändert nur die Anzeige.
 */
export function questionTitle(question, answers, named = {}) {
  for (const v of question.title_variants || []) {
    if (evalCond(v.when, answers, named)) return v.title;
  }
  return question.title;
}

/**
 * Build 5: Zeigt die Rechenhilfe das Feld „Master direkt danach“?
 * Ohne calculator_master_if wie bisher immer; sonst nur, wenn die Bedingung erfüllt ist.
 */
export function calculatorShowsMaster(question, answers, named = {}) {
  if (!question.calculator_master_if) return true;
  return evalCond(question.calculator_master_if, answers, named);
}

/** Text in der gewünschten Sprache (Fallback: Deutsch). */
export function t(obj, lang) {
  if (obj === null || obj === undefined) return "";
  if (typeof obj === "string") return obj;
  return obj[lang] ?? obj.de ?? "";
}
