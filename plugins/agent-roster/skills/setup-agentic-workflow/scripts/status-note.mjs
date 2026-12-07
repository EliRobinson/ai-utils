#!/usr/bin/env node
// Checks a handoff note or a plan (a ticket's status files): every section is
// there, in order.
//
//   node scripts/status-note.mjs <note.md> [<note.md> ...]
//
// The notes live in the status folder next to the ownership registry, one per
// ticket. The setup skill's templates/status-note.md is an empty note. A file
// whose name ends `-plan.md` is a plan (`<ticket>-plan.md`, templates/plan-note.md
// is an empty one) and is checked against PLAN_SECTIONS; any other name is a
// handoff note, checked against SECTIONS. Each section is a level-2 heading
// (`## Next step`), matched in any case. A file fails when a section is
// missing or out of order, and gets a warning (not a failure) when it is longer
// than one page (60 lines). Prints one line per
// note and exits 1 when a note fails or cannot be read. Reads only the files
// it is given; writes nothing. No dependencies. Installed by
// setup-agentic-workflow.

import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const SECTIONS = [
  "Goal and ticket",
  "Current state",
  "Branch and last commit",
  "Choices made",
  "Open questions for the owner",
  "Next step",
  "Known risks",
];
// A plan's sections (a file named `*-plan.md`).
export const PLAN_SECTIONS = [
  "Open questions",
  "Files to change",
  "Approach",
  "Risks",
];
// One page.
export const MAX_LINES = 60;

// A plan is told from a handoff note by its file name (any case).
export const isPlan = (file) => /-plan\.md$/i.test(file);

// True when every plan section has a heading: a plan saved under a note's name.
export const looksLikePlan = (text) => checkNote(text, PLAN_SECTIONS).missing.length === 0;

// The sections in `sections`, in the order the headings name them.
const sectionsIn = (lines, sections) => lines
  .map((line) => /^##[ \t]+(.*?)[ \t]*$/.exec(line)?.[1].toLowerCase())
  .map((name) => sections.findIndex((s) => s.toLowerCase() === name))
  .filter((i) => i !== -1);

// { missing: sections with no heading, outOfOrder: sections whose heading comes
// after a later section's, tooLong: more than MAX_LINES lines }. `sections`
// is SECTIONS for a note, PLAN_SECTIONS for a plan.
export function checkNote(text, sections = SECTIONS) {
  const lines = text.replace(/\r?\n$/, "").split(/\r?\n/);
  const found = sectionsIn(lines, sections);
  const outOfOrder = found.filter((i, at) => found.slice(0, at).some((earlier) => earlier > i)).map((i) => sections[i]);
  return {
    missing: sections.filter((_, i) => !found.includes(i)),
    outOfOrder: [...new Set(outOfOrder)],
    tooLong: lines.length > MAX_LINES,
  };
}

function main(files) {
  if (files.length === 0) throw new Error("give at least one note file");
  let bad = 0;
  for (const file of files) {
    let text;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch (error) {
      bad += 1;
      console.log(`${file}: cannot read it (${error.code ?? error.message})`);
      continue;
    }
    const { missing, outOfOrder, tooLong } = checkNote(text, isPlan(file) ? PLAN_SECTIONS : SECTIONS);
    const problems = [
      ...(missing.length ? [`missing section: ${missing.join(", ")}`] : []),
      ...(missing.length && !isPlan(file) && looksLikePlan(text) ? ["(a plan is named <ticket>-plan.md)"] : []),
      ...(outOfOrder.length ? [`out of order: ${outOfOrder.join(", ")}`] : []),
    ];
    if (problems.length) bad += 1;
    console.log(problems.length ? `${file}: ${problems.join("; ")}` : `ok ${file}`);
    if (tooLong) console.log(`${file}: warning: longer than one page (${MAX_LINES} lines)`);
  }
  process.exitCode = bad === 0 ? 0 : 1;
}

const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
};
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`status-note: ${error.message}\n`);
    process.exitCode = 2;
  }
}
