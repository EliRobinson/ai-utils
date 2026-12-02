#!/usr/bin/env node
// Checks that a handoff note (a ticket's status file) has every section.
//
//   node scripts/status-note.mjs <note.md> [<note.md> ...]
//
// The notes live in the status folder next to the ownership registry, one per
// ticket (docs/agents/multi-agent.md, "Handoff notes"). Each section is a
// level-2 heading (`## Next step`), matched in any case. Prints one line per
// note and exits 1 when a note misses a section or cannot be read. Reads only
// the files it is given; writes nothing. No dependencies. Installed by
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

// The sections whose `## <name>` heading the note lacks, in SECTIONS order.
export function missingSections(text) {
  const headings = new Set(
    text.split(/\r?\n/)
      .map((line) => /^##[ \t]+(.*?)[ \t]*$/.exec(line))
      .filter(Boolean)
      .map((m) => m[1].toLowerCase()),
  );
  return SECTIONS.filter((name) => !headings.has(name.toLowerCase()));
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
    const missing = missingSections(text);
    if (missing.length > 0) bad += 1;
    console.log(missing.length === 0 ? `ok ${file}` : `${file}: missing section: ${missing.join(", ")}`);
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
