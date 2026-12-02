#!/usr/bin/env node
// Checks a handoff note (a ticket's status file): every section is there, in
// order.
//
//   node scripts/status-note.mjs <note.md> [<note.md> ...]
//
// The notes live in the status folder next to the ownership registry, one per
// ticket. The setup skill's templates/status-note.md is an empty note. Each
// section is a level-2 heading (`## Next step`), matched in any case. A note
// fails when a section is missing or out of order, and gets a warning (not a
// failure) when it is longer than one page (60 lines). Prints one line per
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
// One page.
export const MAX_LINES = 60;

// The note's sections, in the order its headings name them.
const sectionsIn = (lines) => lines
  .map((line) => /^##[ \t]+(.*?)[ \t]*$/.exec(line)?.[1].toLowerCase())
  .map((name) => SECTIONS.findIndex((s) => s.toLowerCase() === name))
  .filter((i) => i !== -1);

// { missing: sections with no heading, outOfOrder: sections whose heading comes
// after a later section's, tooLong: more than MAX_LINES lines }.
export function checkNote(text) {
  const lines = text.replace(/\r?\n$/, "").split(/\r?\n/);
  const found = sectionsIn(lines);
  const outOfOrder = found.filter((i, at) => found.slice(0, at).some((earlier) => earlier > i)).map((i) => SECTIONS[i]);
  return {
    missing: SECTIONS.filter((_, i) => !found.includes(i)),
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
    const { missing, outOfOrder, tooLong } = checkNote(text);
    const problems = [
      ...(missing.length ? [`missing section: ${missing.join(", ")}`] : []),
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
