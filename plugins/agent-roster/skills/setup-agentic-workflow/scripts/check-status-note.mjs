#!/usr/bin/env node
// Self-check for status-note.mjs: table-driven, one behaviour per case.
//
//   node scripts/check-status-note.mjs
//
// Exit 0 when every case passes. Pure: reads no file. Installed by the
// setup-agentic-workflow skill.

import { SECTIONS, missingSections } from "./status-note.mjs";

// A note with these section headings, each followed by one line of text.
const note = (headings) => headings.map((h) => `## ${h}\n\nSome text.\n`).join("\n");
const without = (name) => SECTIONS.filter((s) => s !== name);
const missing = (text) => missingSections(text).join(", ") || "none";

// [behaviour, note text, expected missing sections]
const CASES = [
  ["a note with every section passes", note(SECTIONS), "none"],
  ...SECTIONS.map((name) => [`a note without "${name}" fails on it`, note(without(name)), name]),
  ["an empty note misses every section", "", SECTIONS.join(", ")],
  ["headings match in any case", note(SECTIONS.map((s) => s.toUpperCase())), "none"],
  ["a heading with trailing spaces counts", note(SECTIONS.map((s) => `${s}   `)), "none"],
  ["a heading with a title line above counts", `# Status: 12\n\n${note(SECTIONS)}`, "none"],
  ["a section name in body text does not count", `${note(without("Next step"))}\nNext step: ship it.\n`, "Next step"],
  ["a level-3 heading does not count", `${note(without("Known risks"))}\n### Known risks\n`, "Known risks"],
  ["Windows line endings are read", note(SECTIONS).replace(/\n/g, "\r\n"), "none"],
];

let failed = 0;
for (const [behaviour, text, expected] of CASES) {
  const got = missing(text);
  const ok = got === expected;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${behaviour}${ok ? "" : `: got ${got}, expected ${expected}`}`);
}
console.log(failed === 0 ? `\nAll ${CASES.length} cases pass.` : `\n${failed} of ${CASES.length} cases failed.`);
process.exitCode = failed === 0 ? 0 : 1;
