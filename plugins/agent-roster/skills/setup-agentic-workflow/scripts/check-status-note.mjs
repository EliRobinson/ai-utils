#!/usr/bin/env node
// Self-check for status-note.mjs: table-driven, one behaviour per case.
//
//   node scripts/check-status-note.mjs
//
// Exit 0 when every case passes. Reads no file except the setup skill's empty
// note, templates/status-note.md, when it sits next to this copy (in the
// plugin); a copy installed in a repo says it skipped that case. Installed by
// the setup-agentic-workflow skill.

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { MAX_LINES, PLAN_SECTIONS, SECTIONS, checkNote, isPlan, looksLikePlan } from "./status-note.mjs";

// A note with these section headings, each followed by one line of text.
const note = (headings) => headings.map((h) => `## ${h}\n\nSome text.\n`).join("\n");
const without = (name) => SECTIONS.filter((s) => s !== name);
const list = (names) => names.join(", ") || "none";
const missing = (text) => list(checkNote(text).missing);
const outOfOrder = (text) => list(checkNote(text).outOfOrder);
const swapped = [SECTIONS[1], SECTIONS[0], ...SECTIONS.slice(2)];
const lines = (n) => Array.from({ length: n }, () => "x").join("\n");

// [behaviour, got, expected]
const CASES = [
  ["a note with every section passes", missing(note(SECTIONS)), "none"],
  ...SECTIONS.map((name) => [`a note without "${name}" fails on it`, missing(note(without(name))), name]),
  ["an empty note misses every section", missing(""), list(SECTIONS)],
  ["headings match in any case", missing(note(SECTIONS.map((s) => s.toUpperCase()))), "none"],
  ["a heading with trailing spaces counts", missing(note(SECTIONS.map((s) => `${s}   `))), "none"],
  ["a heading with a title line above counts", missing(`# Status: 12\n\n${note(SECTIONS)}`), "none"],
  ["a section name in body text does not count", missing(`${note(without("Next step"))}\nNext step: ship it.\n`), "Next step"],
  ["a level-3 heading does not count", missing(`${note(without("Known risks"))}\n### Known risks\n`), "Known risks"],
  ["Windows line endings are read", missing(note(SECTIONS).replace(/\n/g, "\r\n")), "none"],
  // Order.
  ["sections in order are not out of order", outOfOrder(note(SECTIONS)), "none"],
  ["a section before an earlier one is out of order", outOfOrder(note(swapped)), SECTIONS[0]],
  ["the last section first puts every later heading out of order",
    outOfOrder(note([SECTIONS[6], ...SECTIONS.slice(0, 6)])), list(SECTIONS.slice(0, 6))],
  // Length: a warning, not a failure.
  [`${MAX_LINES} lines is one page`, checkNote(lines(MAX_LINES)).tooLong, false],
  [`${MAX_LINES + 1} lines is longer than one page`, checkNote(lines(MAX_LINES + 1)).tooLong, true],
];

// Plans: same checks against PLAN_SECTIONS; the file name decides the mode.
const planMissing = (text) => list(checkNote(text, PLAN_SECTIONS).missing);
const planOutOfOrder = (text) => list(checkNote(text, PLAN_SECTIONS).outOfOrder);
const PLAN_CASES = [
  ["a plan with every section passes", planMissing(note(PLAN_SECTIONS)), "none"],
  ...PLAN_SECTIONS.map((name) => [`a plan without "${name}" fails on it`,
    planMissing(note(PLAN_SECTIONS.filter((s) => s !== name))), name]),
  ["a plan in order is not out of order", planOutOfOrder(note(PLAN_SECTIONS)), "none"],
  ["a plan section before an earlier one is out of order",
    planOutOfOrder(note([PLAN_SECTIONS[1], PLAN_SECTIONS[0], ...PLAN_SECTIONS.slice(2)])), PLAN_SECTIONS[0]],
  ["a handoff note fails the plan check", planMissing(note(SECTIONS)), list(PLAN_SECTIONS.filter((s) => !SECTIONS.includes(s)))],
  ["a plan fails the note check", missing(note(PLAN_SECTIONS)), list(SECTIONS)],
  ["a name ending -plan.md is a plan", isPlan("97-plan.md"), true],
  ["a name ending -agents.txt is not a plan", isPlan("97-agents.txt"), false],
  ["a handoff note name is not a plan", isPlan("97.md"), false],
  ["a name that only contains plan is not a plan", isPlan("plan-97.md"), false],
  ["a plan name in any case is a plan", isPlan("97-Plan.md"), true],
  ["a full path ending -plan.md is a plan", isPlan("/a/status/97-plan.md"), true],
  ["a plan under a note's name looks like a plan", looksLikePlan(note(PLAN_SECTIONS)), true],
  ["a handoff note does not look like a plan", looksLikePlan(note(SECTIONS)), false],
];
CASES.push(...PLAN_CASES);

// The setup skill's empty note must pass its own check.
const template = fileURLToPath(new URL("../templates/status-note.md", import.meta.url));
if (fs.existsSync(template)) {
  const text = fs.readFileSync(template, "utf8");
  CASES.push(["the shipped template has every section", missing(text), "none"]);
  CASES.push(["the shipped template is in order", outOfOrder(text), "none"]);
  CASES.push(["the shipped template fits one page", checkNote(text).tooLong, false]);
} else {
  console.log("skip the shipped template cases: templates/status-note.md is not next to this copy");
}

const planTemplate = fileURLToPath(new URL("../templates/plan-note.md", import.meta.url));
if (fs.existsSync(planTemplate)) {
  const text = fs.readFileSync(planTemplate, "utf8");
  CASES.push(["the shipped plan template has every section", planMissing(text), "none"]);
  CASES.push(["the shipped plan template is in order", planOutOfOrder(text), "none"]);
  CASES.push(["the shipped plan template fits one page", checkNote(text, PLAN_SECTIONS).tooLong, false]);
} else {
  console.log("skip the shipped plan template cases: templates/plan-note.md is not next to this copy");
}

let failed = 0;
for (const [behaviour, got, expected] of CASES) {
  const ok = got === expected;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${behaviour}${ok ? "" : `: got ${got}, expected ${expected}`}`);
}
console.log(failed === 0 ? `\nAll ${CASES.length} cases pass.` : `\n${failed} of ${CASES.length} cases failed.`);
process.exitCode = failed === 0 ? 0 : 1;
