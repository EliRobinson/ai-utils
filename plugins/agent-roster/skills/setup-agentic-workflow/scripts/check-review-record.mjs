#!/usr/bin/env node
// Self-check for review-record.mjs: table-driven, one behaviour per case.
//
//   node scripts/check-review-record.mjs
//
// Part 1 runs sample bodies through `lint` and through the real review gate
// hook, in a throwaway repo, and fails when their verdicts differ: the hook and
// the linter must read one rule table. Part 2 checks the rounds format on
// `lint` alone (the hook reads only the level format). Part 3 checks `build`.
// Exit 0 when every case passes. Touches nothing outside a temp folder.
// No dependencies. Installed by the setup-agentic-workflow skill.

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildRecord, detectFormat, lintBody } from "./review-record.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "review-record-")));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
const git = (...args) => execFileSync("git", ["-c", "user.name=check", "-c", "user.email=check@example.invalid", ...args], { cwd: tmp, env, stdio: "pipe" });
// An empty diff against origin/main is Normal: the spec critic on Opus, a fix check by spec-critic on Sonnet.
git("init", "-q", "-b", "main");
git("commit", "-q", "--allow-empty", "-m", "init");
git("update-ref", "refs/remotes/origin/main", "HEAD");

const runNode = (script, args, input) => spawnSync("node", [path.join(here, script), ...args], { cwd: tmp, env, input, encoding: "utf8" });
const hookRefuses = (body) => {
  fs.writeFileSync(path.join(tmp, "body.md"), body);
  const call = { tool_name: "Bash", tool_input: { command: "gh pr create --title t --body-file body.md" }, cwd: tmp };
  return runNode("review-gate-hook.mjs", [], JSON.stringify(call)).status === 2;
};
const lintRefuses = (body, ...flags) => {
  fs.writeFileSync(path.join(tmp, "body.md"), body);
  return runNode("review-record.mjs", ["lint", "body.md", ...flags]).status === 1;
};

// A valid level record, from the writer; each case changes one thing in it.
const LEVEL = {
  level: "Normal",
  fixChecks: [{ agent: "spec-critic", model: "Sonnet" }],
  reviewers: { "Spec critic": "Opus" },
  findings: [{ reviewer: "Spec critic", text: "the empty diff reads as Small", disposition: "fixed" }],
};
const level = (change = {}) => buildRecord({ ...LEVEL, ...change });
const FINDING = "- Spec critic: the empty diff reads as Small [fixed]";
const swap = (body, from, to) => {
  if (!body.includes(from)) throw new Error(`the sample has no ${JSON.stringify(from)}`);
  return body.replace(from, to);
};
const filed = (id) => swap(level(), "[fixed]", `[filed ${id}]`).replace("1 fixed", "1 filed");

// [behaviour, body, "ok" | "refuse"]. Level format: lint and the hook must agree.
const LEVEL_CASES = [
  ["a complete record passes", level(), "ok"],
  ["a record with no findings passes", level({ findings: [], fixChecks: [{ notNeeded: "nothing was fixed" }] }), "ok"],
  ["a declined finding with a reason passes", level({ findings: [{ ...LEVEL.findings[0], disposition: "declined", reason: "the guard reads no flags" }] , fixChecks: [{ notNeeded: "nothing was fixed" }] }), "ok"],
  ["a #123 ticket passes", filed("#123"), "ok"],
  ["a PROJ-42 ticket passes", filed("PROJ-42"), "ok"],
  ["an n_m0o8h5c ticket passes", filed("n_m0o8h5c"), "ok"],
  ["a tool-prefixed ticket is refused by default", filed("spotlight:n_m0o8h5c"), "refuse"],
  ["a ticket with no digit is refused", filed("TODO"), "refuse"],
  ["two ticket IDs in one tag are refused", filed("#1 #2"), "refuse"],
  ["explanation after the tag text is refused", swap(level(), "[fixed]", "[fixed: wording corrected]"), "refuse"],
  ["text after the tag is refused", swap(level(), "[fixed]", "[fixed] see the fix"), "refuse"],
  ["a finding with no tag is refused", swap(level(), " [fixed]", ""), "refuse"],
  ["a second tag that disagrees with the table is refused", swap(level(), "[fixed]", "[fixed] [filed #9]"), "refuse"],
  ["a table count that is not the finding count is refused", swap(level(), "| 1        | 1 fixed", "| 2        | 1 fixed"), "refuse"],
  ["a disposition that is not the tag is refused", swap(level(), "1 fixed", "1 declined"), "refuse"],
  ["a missing Fix check line is refused", swap(level(), /Fix check: .*\n/.exec(level())[0], ""), "refuse"],
  ["a missing Level line is refused", swap(level(), "Level: Normal\n", ""), "refuse"],
  ["a reviewer on Fable is refused", swap(level(), "| Opus ", "| Fable"), "refuse"],
  ["a missing reviewer row is refused", swap(level(), /\| Copy critic .*\n/.exec(level())[0], ""), "refuse"],
];
// [behaviour, body, format flags, tool flags, "ok" | "refuse"]. Rounds format: lint only.
const rounds = (change = {}) => buildRecord({ ...LEVEL, format: "rounds", reviewers: Object.fromEntries(Object.keys(LEVEL.reviewers).concat("Thermonuclear", "Correctness critic", "Security critic", "Copy critic", "DRY critic", "Design critic", "Accessibility critic").map((r) => [r, "Sonnet"])), ...change });
const ROUNDS_CASES = [
  ["a complete rounds record passes", rounds(), [], "ok"],
  ["Rounds 2 with no owner line is refused", swap(rounds(), "Rounds: 1", "Rounds: 2"), [], "refuse"],
  ["Rounds 2 with the owner line passes", rounds({ rounds: 2, ownerAllowed: [{ n: 2, note: "Eli, in chat" }] }), [], "ok"],
  ["a rounds table row saying not needed is refused", swap(rounds(), /\| Copy critic .*\n/.exec(rounds())[0], "| Copy critic | not needed | 0 | none |\n"), [], "refuse"],
  ["a tool-prefixed ticket passes when the tool is named", swap(rounds(), "[fixed]", "[filed spotlight:n_x1]").replace("1 fixed", "1 filed"), ["--ticket-tool", "spotlight"], "ok"],
  ["a tool-prefixed ticket is refused when the tool is not named", swap(rounds(), "[fixed]", "[filed spotlight:n_x1]").replace("1 fixed", "1 filed"), [], "refuse"],
];
// [behaviour, body, the error it must give]. Format detection.
const BOTH = swap(level(), "Level: Normal", "Level: Normal\nRounds: 1");
const NEITHER = swap(level(), "Level: Normal\n", "");
const DETECT_CASES = [
  ["a Rounds line means the rounds format", rounds(), "rounds"],
  ["a Level line means the level format", level(), "level"],
  ["a Rounds line and a Level line are refused", BOTH, "both"],
  ["no Rounds line and no Level line are refused", NEITHER, "neither"],
];

let failed = 0;
const report = (name, ok, detail = "") => {
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `  ${detail}`}`);
};
const verdict = (refused) => (refused ? "refuse" : "ok");

try {
  for (const [name, body, want] of LEVEL_CASES) {
    const linted = verdict(lintRefuses(body));
    const hooked = verdict(hookRefuses(body));
    report(`lint says ${want}: ${name}`, linted === want, `lint ${linted}`);
    report(`the hook agrees with lint: ${name}`, hooked === linted, `hook ${hooked}, lint ${linted}`);
  }
  for (const [name, body, flags, want] of ROUNDS_CASES) {
    const linted = verdict(lintRefuses(body, ...flags));
    report(`lint says ${want}: ${name}`, linted === want, `lint ${linted}`);
  }
  for (const [name, body, want] of DETECT_CASES) {
    const got = detectFormat(body);
    report(name, got.format === want || (got.error ?? "").includes(want), JSON.stringify(got));
  }
  // lint names the line of a bad finding.
  const bad = swap(level(), "[fixed]", "[fixed: wording corrected]");
  const line = bad.split("\n").findIndex((l) => l.includes("wording corrected")) + 1;
  const found = lintBody(bad, { format: "level" }).problems;
  report("lint points at the line of a bad finding", found.some((p) => p.line === line), JSON.stringify(found));
  // build refuses input that would make a bad record, and moves detail before the tag.
  const one = (f) => () => level({ findings: [{ ...LEVEL.findings[0], ...f }] });
  const BUILD_REFUSES = [
    ["a reason with a closing bracket", one({ disposition: "declined", reason: "see [1] for why" })],
    ["a reason with a line break", one({ disposition: "declined", reason: "one\ntwo" })],
    ["a declined finding with no reason", one({ disposition: "declined" })],
    ["a ticket that is not one ID", one({ disposition: "filed", ticket: "#1 #2" })],
    ["a fixed finding that carries a reason", one({ reason: "done" })],
    ["finding text with a line break", one({ text: "a\nb" })],
    ["a reviewer it does not know", one({ reviewer: "Linter" })],
    ["a rounds record with a reviewer that has no model", () => buildRecord({ ...LEVEL, format: "rounds" })],
  ];
  for (const [name, make] of BUILD_REFUSES) {
    let message = null;
    try {
      make();
    } catch (error) {
      message = error.message;
    }
    report(`build refuses ${name}`, message !== null, "it built a record");
  }
  const detailed = level({ findings: [{ ...LEVEL.findings[0], detail: "UNVERIFIED until a dry run" }] });
  report("build puts detail before the tag", /UNVERIFIED until a dry run\) \[fixed\]$/m.test(detailed), detailed);
  report("build computes the table counts", /\| Spec critic\s+\| Opus\s+\| 1\s+\| 1 fixed\s+\|/.test(level()), level());
  const tooled = buildRecord({ ...LEVEL, findings: [{ ...LEVEL.findings[0], disposition: "filed", ticket: "spotlight:n_x1" }] }, { tools: ["spotlight"] });
  report("build writes a tool-prefixed ticket when the tool is named", tooled.includes("[filed spotlight:n_x1]"), tooled);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} case(s) failed.` : "\nAll cases pass.");
process.exitCode = failed ? 1 : 0;
