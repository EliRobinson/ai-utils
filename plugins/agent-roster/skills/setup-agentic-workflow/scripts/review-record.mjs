#!/usr/bin/env node
// The `## Review` record: the one place its rules live, and a writer and a
// linter for it. review-gate-hook.mjs imports recordProblems from here, so the
// hook, `lint` and `build` can never disagree about what a valid record is.
//
//   node scripts/review-record.mjs build <findings.json> [--ticket-tool <name>]
//       Prints the exact `## Review` block for a JSON file of findings, with
//       every count computed. Refuses input that would make a bad record.
//   node scripts/review-record.mjs lint <body-file> [--format level|rounds]
//       [--ticket-tool <name>] [--head <ref>] [--base <ref>] [--structure-only]
//       Checks a drafted PR body by the hook's rules and prints each problem
//       with its line. Exit 0 when clean, 1 when not, 2 on a usage error.
//
// Two formats exist. "level" is the one the review gate hook reads: a `Level:`
// line, a `Fix check:` line and optional `Merges reviewed:`. "rounds" is the
// older one: a `Rounds: N` line. `lint` reads the format from the body (a
// `Rounds:` line or a `Level:` line, and an error when it has neither or both)
// unless --format says. For the level format `lint` asks review-level.mjs for
// the PR head's level, as the hook does; --structure-only skips that and takes
// the level and the fix check agent from the record itself.
//
// Why: finding lines must END with exactly one tag, and the explanation goes
// before it. Writing the record by hand got that wrong often enough, and the
// hook only said so when the PR was already open.
//
// No dependencies. review-level.mjs is loaded only by `lint` and `build` when
// they read the level from git. Installed by the setup-agentic-workflow skill.

import fs from "node:fs";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------- the record

// The reviewers, as the record names them, and the subagent in
// .claude/agents/ that runs each one. Either spelling is accepted.
export const AGENTS = {
  Thermonuclear: "thermonuclear-reviewer",
  "Correctness critic": "correctness-critic",
  "Spec critic": "spec-critic",
  "Security critic": "security-critic",
  "Copy critic": "copy-critic",
  "DRY critic": "dry-critic",
  "Design critic": "design-critic",
  "Accessibility critic": "accessibility-critic",
};
export const REVIEWERS = Object.keys(AGENTS);
export const MODELS = ["Opus", "Sonnet", "Haiku"];
export const MODEL_LIST = `${MODELS.slice(0, -1).join(", ")} or ${MODELS.at(-1)}`;
export const KINDS = ["fixed", "declined", "filed"];
const FORMATS = ["level", "rounds"];
// The levels review-level.mjs gives. Copied, not imported: that module loads only when git is read.
const LEVEL_NAMES = ["Small", "Normal", "Risky"];
const FIX_CHECK = "Fix check";
const zeroCounts = () => Object.fromEntries(KINDS.map((k) => [k, 0]));

// Folding spaces around "/" lets the old combined "Spec / security / copy critic"
// row be recognised as one name, and so refused as unknown.
const key = (text) =>
  text.replace(/^[`*_]+|[`*_]+$/g, "").trim().toLowerCase().replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ");
const reviewerNamed = (text) =>
  REVIEWERS.find((name) => key(name) === key(text) || AGENTS[name] === key(text)) ?? null;
const cells = (row) =>
  row.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());

// Lines GitHub renders as prose: no HTML comments, no fenced code blocks.
function renderedLines(body) {
  const out = [];
  let fence = null;
  for (const line of body.replace(/<!--[\s\S]*?(?:-->|$)/g, "").split(/\r?\n/)) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence === null && m) fence = m[1];
    else if (fence !== null && m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null;
    else if (fence === null) out.push(line);
  }
  return out;
}

// `tools` names the ticketing tools whose `<tool>:<id>` form also counts, such as
// `[filed jira:PROJ-42]`. Off by default: the hook allows only the bare ID.
const TOOL_NAME = /^[a-z][a-z0-9-]*$/i;
// A tool name goes into a RegExp, so every caller's list is checked here.
function checkTools(tools) {
  for (const t of tools) if (!TOOL_NAME.test(t)) throw new Error(`ticket tool ${JSON.stringify(t)}: use letters, digits and - only, starting with a letter`);
}
// Who a finding line's prefix names: a reviewer, or `Fix check` in the level format. Null when neither.
const findingAuthor = (name, format) => (format === "level" && key(name) === key(FIX_CHECK) ? FIX_CHECK : reviewerNamed(name));
const authorList = (format) => [...REVIEWERS, ...(format === "level" ? [FIX_CHECK] : [])].join(", ");

function dispositionOf(tag, tools = []) {
  if (/^fixed$/i.test(tag)) return "fixed";
  if (/^declined:\s*\S/i.test(tag)) return "declined";
  // One ticket ID in the repo's ticketing tool (docs/agents/issue-tracker.md):
  // "#123" for GitHub, "PROJ-42" or similar elsewhere. It must hold a digit and only letters, digits and # . _ -.
  if (/^filed\s+(?=[\w#.-]*\d)[\w#.-]+$/i.test(tag)) return "filed";
  const named = tools.some((t) => new RegExp(`^filed\\s+${t}:(?=[\\w#.-]*\\d)[\\w#.-]+$`, "i").test(tag));
  return named ? "filed" : null;
}
const filedForm = (tools) => ["[filed <ticket ID>]", ...tools.map((t) => `[filed ${t}:<ticket ID>]`)].join(" or ");

// The rendered lines of the one `## <name>` section: { section } or { error }.
function namedSection(body, name) {
  const lines = renderedLines(body ?? "");
  const heading = new RegExp(`^##[ \\t]+${name}[ \\t]*#*[ \\t]*$`, "i");
  const starts = lines.flatMap((l, i) => (heading.test(l) ? [i] : []));
  if (starts.length === 0) return { error: `the PR body has no \`## ${name}\` section` };
  if (starts.length > 1) return { error: `the PR body has more than one \`## ${name}\` section` };
  const section = [];
  for (const line of lines.slice(starts[0] + 1)) {
    if (/^#{1,2}[ \t]/.test(line)) break;
    section.push(line);
  }
  return { section };
}
const reviewSection = (body) => namedSection(body, "Review");

// The values of the section's `<label>:` lines, bold or not.
const labelledIn = (section, label) => section.flatMap((l) => {
  const m = new RegExp(`^[ \\t]*[*_]*${label}[*_]*[ \\t]*:[*_]*[ \\t]*(.*?)[ \\t]*$`, "i").exec(l);
  return m ? [m[1]] : [];
});

// The shas on the record's `Merges reviewed:` line, read as the hook reads
// it: only from the `## Review` section, never from comments, code blocks or
// other text in the body. merge-check.mjs uses this, so both see one list.
export function reviewedMerges(body) {
  const { section } = reviewSection(body);
  return section ? labelledIn(section, "merges reviewed").flatMap(shasIn) : [];
}

// Parse the Review section: { rows, findings, problems } or { error }.
function parseRecord(body, { format = "level", tools = [] } = {}) {
  const { section, error } = reviewSection(body);
  if (error) return { error };
  const header = section.findIndex((l) => l.trim().startsWith("|"));
  const head = header === -1 ? [] : cells(section[header]).map((c) => c.toLowerCase());
  if (head.join("|") !== "reviewer|model|findings|disposition") {
    return { error: "the Review section has no `| Reviewer | Model | Findings | Disposition |` table" };
  }
  const separator = section[header + 1] ?? "";
  if (!/^\s*\|?[\s:|-]+\|?\s*$/.test(separator) || !separator.includes("-")) {
    return { error: "the Review table has no `| --- |` separator row under its header" };
  }
  // The level line, and the fix check lines: one fix check, more only up to
  // the one an `Owner allowed fix check N:` line names.
  const labelled = (label) => labelledIn(section, label);
  // The highest N of the section's `Owner allowed <what> N: <when and where>` lines, and at least 1.
  const allowedUpTo = (what) => Math.max(1, ...section.flatMap((l) => {
    const m = new RegExp(`^[ \\t]*[*_]*owner allowed ${what} (\\d+)[*_]*[ \\t]*:[ \\t]*\\S`, "i").exec(l);
    return m ? [Number(m[1])] : [];
  }));
  const levelLines = labelled("level");
  const roundLines = labelled("rounds");
  const rounds = { lines: roundLines, allowedUpTo: allowedUpTo("round") };
  const fixChecks = { lines: labelled("fix check"), allowedUpTo: allowedUpTo("fix check") };
  const mergeLines = labelled("merges reviewed");
  const mergesReviewed = mergeLines.flatMap(shasIn);
  const rows = [];
  for (const line of section.slice(header + 2)) {
    if (!line.trim().startsWith("|")) break;
    rows.push(cells(line));
  }
  // A merges line with no sha would otherwise drop the Opus rule unseen. One
  // line only, so the record lists every merge in one place.
  const problems = mergeLines.filter((l) => format === "level" && shasIn(l).length === 0)
    .map((l) => `The \`Merges reviewed:\` line "${l}" names no commit sha (7 to 40 hex characters)`);
  if (format === "level" && mergeLines.length > 1) problems.push("the Review section has more than one `Merges reviewed:` line; list every sha on one line");
  // Findings per reviewer, and the fix check's own findings under FIX_CHECK.
  const findings = new Map([...REVIEWERS, FIX_CHECK].map((r) => [r, zeroCounts()]));
  for (const line of section) {
    const item = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+(.*)$/.exec(line)?.[1];
    const prefix = item && /^[`*_]*([a-z][a-z /-]*?)[`*_]*[ \t]*:/i.exec(item);
    const who = prefix && findingAuthor(prefix[1], format);
    const tag = /\[([^\]]*)\][ \t.]*$/.exec(item)?.[1];
    if (!who) {
      // A finding line whose name is misspelt or retired would otherwise vanish.
      if (prefix && tag !== undefined && dispositionOf(tag.trim(), tools) !== null) {
        problems.push(`finding "${item}" names no reviewer; use one of: ${authorList(format)}`);
      }
      continue;
    }
    const kind = tag === undefined ? null : dispositionOf(tag.trim(), tools);
    if (kind === null) problems.push(`finding "${item}" does not end with [fixed], [declined: <why>] or ${filedForm(tools)} (one tag, one ID, nothing after it; put any explanation before the tag)`);
    else findings.get(who)[kind] += 1;
  }
  return { rows, findings, problems, levelLines, fixChecks, mergesReviewed, rounds };
}

// The commit shas in a line (7 to 40 hex characters each). reviewedMerges,
// which merge-check.mjs imports, reads them with this too.
const shasIn = (text) => text.toLowerCase().match(/\b[0-9a-f]{7,40}\b/g) ?? [];
// True when two shas name the same commit: one is a prefix of the other. Both
// ways, since a record may abbreviate either; merge-check.mjs has the full sha.
const sameSha = (a, b) => a.startsWith(b) || b.startsWith(a);
// A fix check line: `<agent>, <model>, <N> findings`, then `, covers <sha>, <sha>`
// when it reviewed merges that are not clean.
const FIX_CHECK_LINE = /^([^,]*),([^,]*),([^,]*?)(?:,\s*covers\s+([0-9a-f]{7,40}(?:\s*,\s*[0-9a-f]{7,40})*))?\s*$/i;
const NOT_NEEDED = "not needed";
// The models a cell names (Opus, Sonnet or Haiku).
const modelsIn = (text) => MODELS.filter((m) => new RegExp(`(?:^|[^a-z])${m}(?:$|[^a-z])`, "i").test(text));
// True when `model` is `least` or stronger. MODELS runs from strongest to weakest.
const strongEnough = (model, least) => MODELS.indexOf(model) <= MODELS.indexOf(least);

// The problem with the model `who` ran on, if any: exactly one allowed model,
// never Fable, and at least `least` when the level names one.
const fableProblem = (who, cell) => (/fable/i.test(cell) ? `${who} ran on Fable; reviewers run on ${MODEL_LIST}` : null);
function modelProblem(who, cell, least, level) {
  const fable = fableProblem(who, cell);
  if (fable) return fable;
  const named = modelsIn(cell);
  if (named.length === 0) return `${who} names no ${MODEL_LIST} model, and is not "not needed"`;
  if (named.length > 1) return `${who} names more than one model ("${cell}"); name only the one it ran on`;
  if (least && !strongEnough(named[0], least)) return `${who} ran on ${named[0]}; ${level} needs it on ${least} or stronger`;
  return null;
}

// The level problem, if any: one `Level:` line, the script's level for the head.
function levelProblem(lines, expected) {
  if (lines.length === 0) return `the Review section has no \`Level: ${expected.level}\` line`;
  if (lines.length > 1) return "the Review section has more than one `Level:` line";
  if (key(lines[0]) !== key(expected.level)) {
    return `the record says Level: ${lines[0]}, but review-level.mjs gives ${expected.level} for the PR head (${expected.reasons.join("; ") || "no reason"}). If the base moved, run git fetch origin and review-level.mjs again`;
  }
  return null;
}

// The fix check problems. Each `Fix check: <agent>, <model>, <N> findings`
// line names the agent review-level.mjs names (security-critic when a
// security critic finding was fixed), on its model or stronger, and N sums
// to the fix check's finding lines. A line that ends `, covers <sha>, <sha>`
// is the fix check that reviewed those merges that are not clean: each sha
// is on the `Merges reviewed:` line, and that line needs Opus. Unless the
// covers lines name every sha on the `Merges reviewed:` line, every line
// needs Opus. `Fix check: not needed: <why>` only when nothing was fixed,
// and it covers nothing. A second line needs an `Owner allowed fix check N:` line.
function fixCheckProblems(record, expected) {
  const { lines, allowedUpTo } = record.fixChecks;
  if (lines.length === 0) return ["the Review section has no `Fix check:` line"];
  if (lines.length > allowedUpTo) {
    return [`the record has ${lines.length} fix checks; a second one needs an "Owner allowed fix check ${lines.length}: <when and where>" line`];
  }
  const securityFixed = record.findings.get("Security critic").fixed > 0;
  const agent = securityFixed ? "security-critic" : expected.fixCheck.agent;
  const merges = record.mergesReviewed;
  const anyFixed = REVIEWERS.some((r) => record.findings.get(r).fixed > 0);
  const own = record.findings.get(FIX_CHECK);
  const problems = [];
  // Parse every line first, so a line that does not parse covers nothing.
  const parsed = [];
  for (const line of lines) {
    if (/^not needed:\s*\S/i.test(line)) {
      if (anyFixed) problems.push("Fix check says not needed, but a finding was fixed; name the agent that checked the fixes");
      if (/,\s*covers\b/i.test(line)) problems.push(`Fix check "${line}" says not needed, so it covers no merge`);
      continue;
    }
    const m = FIX_CHECK_LINE.exec(line);
    const [who, model, found] = (m ?? []).slice(1, 4).map((part) => (part ?? "").trim());
    const count = m && /^(\d+) findings?$/i.exec(found)?.[1];
    if (!who || !count) {
      problems.push(`Fix check "${line}" is not like "<agent>, <model>, <N> findings", "<agent>, <model>, <N> findings, covers <sha>", or "not needed: <why>"`);
      continue;
    }
    parsed.push({ line, who, model, count: Number(count), covers: m[4] ? shasIn(m[4]) : [] });
  }
  // Only the lines that cover a merge need Opus when, between them, they
  // cover every merge the record names. Otherwise every line needs Opus.
  const covered = parsed.flatMap((p) => p.covers);
  const allCovered = merges.every((m) => covered.some((c) => sameSha(m, c)));
  let counted = 0;
  for (const { line, who, model, count, covers } of parsed) {
    for (const sha of covers) {
      if (!merges.some((m) => sameSha(m, sha))) problems.push(`Fix check covers ${sha}, but the \`Merges reviewed:\` line does not name it`);
    }
    counted += count;
    if (reviewerNamed(who) !== reviewerNamed(agent)) {
      problems.push(`Fix check ran by ${who}; ${securityFixed ? "a security critic finding was fixed, so" : `at ${expected.level}`} it is ${agent}`);
    }
    const onMerge = covers.length > 0 || (merges.length > 0 && !allCovered);
    const least = onMerge ? "Opus" : expected.fixCheck.model;
    const issue = modelProblem(`Fix check "${line}"`, model, least, onMerge ? "a merge that is not clean" : expected.level);
    const hint = covers.length === 0 && onMerge
      ? `; if a later Opus fix check reviewed the merge, end that line with ", covers <sha>" for every sha on the \`Merges reviewed:\` line`
      : "";
    if (issue) problems.push(issue + hint);
  }
  const listed = KINDS.reduce((sum, k) => sum + own[k], 0);
  if (counted !== listed) problems.push(`Fix check says ${counted} findings, the list has ${listed} "Fix check:" finding lines`);
  if (own.declined > 0) problems.push("a fix check finding is declined; fix it or file it, or ask the owner in chat");
  return problems;
}

// The problems with one table row of reviewer `who`.
// In the rounds format a reviewer always ran: there is no `not needed`, and the
// model cell only has to name an allowed model (a second name is not checked).
function roundsModelProblem(who, cell) {
  return fableProblem(who, cell) ?? (modelsIn(cell).length === 0 ? `${who} names no ${MODEL_LIST} model` : null);
}

function rowProblems(who, [model = "", count = "", summary = ""], found, expected, format) {
  const least = expected.required[who];
  if (format === "level" && key(model) === NOT_NEEDED) {
    const problems = [];
    if (least) problems.push(`${who} says not needed, but ${expected.level} needs it on ${least} or stronger`);
    if (count !== "0" || key(summary) !== "none") problems.push(`${who} is not needed, so its row must have Findings 0 and Disposition none`);
    return problems;
  }
  const problems = [format === "rounds" ? roundsModelProblem(who, model) : modelProblem(who, model, least, expected.level)].filter(Boolean);
  if (!/^\d+$/.test(count)) return [...problems, `${who}: Findings must be a whole number`];
  const total = KINDS.reduce((sum, k) => sum + found[k], 0);
  if (Number(count) !== total) problems.push(`${who}: table says ${count} findings, the list has ${total}`);
  const claimed = zeroCounts();
  const text = summary.toLowerCase().trim();
  const summaryPart = new RegExp(`^(\\d+)\\s+(${KINDS.join("|")})$`);
  if (text !== "none") {
    for (const part of text.split(",")) {
      const m = summaryPart.exec(part.trim());
      if (!m) return [...problems, `${who}: Disposition "${summary}" is not like "2 fixed, 1 declined" or "none"`];
      claimed[m[2]] += Number(m[1]);
    }
  }
  if (KINDS.some((k) => claimed[k] !== found[k])) problems.push(`${who}: Disposition "${summary}" does not match its finding lines`);
  return problems;
}

// The rounds problem, if any: one `Rounds: N` line, N = 1, or higher only up to
// the round an `Owner allowed round N:` line names.
function roundsProblem({ lines, allowedUpTo }) {
  if (lines.length === 0) return "the Review section has no `Rounds: 1` line";
  if (lines.length > 1) return "the Review section has more than one `Rounds:` line";
  const n = /^\d+$/.test(lines[0]) ? Number(lines[0]) : 0;
  if (n < 1) return `Rounds must be a whole number of 1 or more, not "${lines[0]}"`;
  if (n > allowedUpTo) {
    return `Rounds is ${n}; a PR gets one round of review unless the record has an "Owner allowed round ${n}: <when and where>" line`;
  }
  return null;
}

// Which record format a body is written in: a `Rounds:` line means "rounds", a
// `Level:` line means "level". { format } or { error }.
export function detectFormat(body) {
  const { section, error } = reviewSection(body);
  if (error) return { error };
  const rounds = labelledIn(section, "rounds").length > 0;
  const level = labelledIn(section, "level").length > 0;
  if (rounds && level) return { error: "the Review section has both a `Rounds:` line and a `Level:` line; use one format" };
  if (!rounds && !level) return { error: "the Review section has neither a `Level:` line nor a `Rounds:` line, so its format is unknown" };
  return { format: rounds ? "rounds" : "level" };
}

// Every problem with the body's Review record. An empty list means it passes.
// opts.format is "level" (the default; the format the review gate hook reads:
// Level, Fix check, Merges reviewed) or "rounds" (the older Rounds line).
// opts.tools lists ticketing tools whose `[filed <tool>:<id>]` form also counts.
// expect() gives review-level.mjs's result for the PR head, or throws; the
// rounds format does not use it.
export function recordProblems(body, expect, { format = "level", tools = [] } = {}) {
  checkTools(tools);
  const record = parseRecord(body, { format, tools });
  if (record.error) return [record.error];
  const { rows, findings } = record;
  const problems = [...record.problems];
  let expected = { level: null, required: {} };
  if (format === "rounds") {
    const issue = roundsProblem(record.rounds);
    if (issue) problems.push(issue);
  } else {
    try {
      expected = expect();
    } catch (error) {
      return [...problems, error.message];
    }
    // A reviewer the script needs that the gate does not know would never be checked.
    for (const who of Object.keys(expected.required)) {
      if (!REVIEWERS.includes(who)) problems.push(`review-level.mjs needs "${who}", which is not a reviewer the gate knows; update the gate`);
    }
    const levelIssue = levelProblem(record.levelLines, expected);
    if (levelIssue) problems.push(levelIssue);
    problems.push(...fixCheckProblems(record, expected));
    if (findings.get("Security critic").declined > 0) {
      problems.push("a Security critic finding is declined; fix it, or ask the owner in chat and record their choice");
    }
  }
  const seen = new Set();
  for (const [name = "", ...rest] of rows) {
    const who = reviewerNamed(name);
    if (!who) {
      problems.push(`table row "${name}" is not one of: ${REVIEWERS.join(", ")}`);
      continue;
    }
    if (seen.has(who)) problems.push(`${who} has more than one row`);
    seen.add(who);
    problems.push(...rowProblems(who, rest, findings.get(who), expected, format));
  }
  for (const who of REVIEWERS) if (!seen.has(who)) problems.push(`${who} has no row in the table`);
  return problems;
}

// The images in a section's lines, as { alt, src }: markdown `![alt](src)` and
// `<img alt src>`. Code spans are skipped. Reference-style images are not read.
function imagesIn(lines) {
  const found = [];
  const attr = (tag, name) => {
    const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
    return (m?.[1] ?? m?.[2] ?? "").trim();
  };
  for (const line of lines.map((l) => l.replace(/`[^`]*`/g, ""))) {
    for (const m of line.matchAll(/!\[([^\][]*)\]\(\s*<?([^)\s>]*)/g)) found.push({ alt: m[1].trim(), src: m[2] });
    for (const m of line.matchAll(/<img\b[^<>]*>/gi)) found.push({ alt: attr(m[0], "alt"), src: attr(m[0], "src") });
  }
  return found;
}

// A section's lines with table cells and list markers split out, so
// `| Not shot: why |` and `- Not shot: why` read like `Not shot: why`.
const labelLines = (section) => section.flatMap((l) =>
  l.trim().startsWith("|") ? cells(l) : [l.replace(/^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+/, "")]);

// The `## Screenshots` problems when the diff changes UI (docs/agents/review-gate.md,
// "Screenshots"): [] or one message. Needs `Not shot: <why>`, or a Before and an
// After image (`Before: none, <why>` stands in for the Before). `uploaded` is
// true once the PR is open (ready and merge): every image must be an https link,
// not a local path that gh --attach left behind.
function screenshotProblems(body, expected, uploaded) {
  if (expected.screenshotPaths.length === 0) return [];
  const named = expected.screenshotPaths.slice(0, 3).join(", ");
  const escape = "Fix this, or write a `Not shot: <why>` line.";
  const { section, error } = namedSection(body, "Screenshots");
  if (error) return [`${error}, and the diff changes UI (${named}). Add \`## Screenshots\` with a Before and an After image. ${escape}`];
  const labelled = labelLines(section);
  // A real reason: not empty, and not the `<why>` placeholder.
  const reason = (value) => /^\S/.test(value ?? "") && !/^<[^>]*>$/.test(value.trim());
  if (labelledIn(labelled, "not shot").some(reason)) return [];
  const images = imagesIn(section);
  const has = (word) => images.some((i) => new RegExp(`^${word}\\b`, "i").test(i.alt));
  const noBefore = labelledIn(labelled, "before").some((v) => /^none[\s,:;.-]+\S/i.test(v) && reason(v.replace(/^none[\s,:;.-]+/i, "")));
  const problems = [];
  if (!has("before") && !noBefore) problems.push("the Screenshots section has no image with alt text starting `Before`, and no `Before: none, <why>` line");
  if (!has("after")) problems.push("the Screenshots section has no image with alt text starting `After`");
  if (uploaded && images.some((i) => !/^https:\/\//i.test(i.src))) {
    problems.push("a Screenshots image is not uploaded (its link is not https); run `gh pr edit <N> --attach <file>` for it (in a public repo, only after the owner's yes)");
  }
  return problems.length ? [`${problems.join("; ")}. ${escape}`] : [];
}

// Every problem with the PR body: the Review record, then the Screenshots section
// when the diff changes UI. `uploaded` is true for an open PR (ready and merge).
export function bodyProblems(body, expect, { uploaded = false, ...options } = {}) {
  let expected;
  const once = () => (expected ??= expect());
  const problems = recordProblems(body, once, options);
  try {
    once();
  } catch {
    return problems; // the record check already reported why the diff cannot be read
  }
  return [...problems, ...screenshotProblems(body, expected, uploaded)];
}

// ------------------------------------------------------------ the linter

// What the record itself says, for the checks that need review-level.mjs's
// answer when there is no git to ask: its level, and the agent on its first
// fix check line. Only the record's own structure is then checked.
function selfExpected(body) {
  const { section = [] } = reviewSection(body);
  const level = labelledIn(section, "level")[0] ?? "Normal";
  const first = labelledIn(section, "fix check")[0] ?? "";
  const agent = /^not needed/i.test(first) ? "spec-critic" : first.split(",")[0].trim() || "spec-critic";
  return { level, reasons: [], required: {}, fixCheck: { agent, model: "Haiku" } };
}

// The line (1-based) a problem points at. A problem quotes the text it found,
// so the first quoted text that is on a body line gives that line; else the
// `## Review` heading. A best guess, not a parser.
function lineOf(problem, bodyLines) {
  for (const [, quoted] of problem.matchAll(/"([^"]+)"/g)) {
    const at = bodyLines.findIndex((l) => l.includes(quoted));
    if (at !== -1) return at + 1;
  }
  const heading = bodyLines.findIndex((l) => /^##[ \t]+review\b/i.test(l));
  return heading === -1 ? 1 : heading + 1;
}

// { format, problems: [{ line, text }] } for a PR body. expect() is
// review-level.mjs's result; without it the record's own level is trusted.
export function lintBody(body, { format, tools = [], expect } = {}) {
  checkTools(tools);
  const found = format ? { format } : detectFormat(body);
  const lines = body.split(/\r?\n/);
  const at = (text) => ({ line: lineOf(text, lines), text });
  if (found.error) return { format: null, problems: [at(found.error)] };
  const list = recordProblems(body, expect ?? (() => selfExpected(body)), { format: found.format, tools });
  return { format: found.format, problems: list.map(at) };
}

// ------------------------------------------------------------ the writer

const TABLE_HEAD = ["Reviewer", "Model", "Findings", "Disposition"];
const oneLine = (what, text) => {
  if (typeof text !== "string" || text.trim() === "") throw new Error(`${what} is empty`);
  if (/[\r\n]/.test(text)) throw new Error(`${what} has a line break; a finding is one line`);
  return text.trim();
};

// The tag at the end of one finding line. Extra explanation does not belong
// in the tag: put it in the finding's `detail`, which goes before the tag.
function tagFor(finding, where, tools) {
  const { disposition: kind, reason, ticket } = finding;
  if (!KINDS.includes(kind)) throw new Error(`${where}: disposition must be one of ${KINDS.join(", ")}, not ${JSON.stringify(kind)}`);
  if (kind === "fixed") {
    if (reason !== undefined || ticket !== undefined) throw new Error(`${where}: a fixed finding takes no reason or ticket; put an explanation in "detail"`);
    return "fixed";
  }
  if (kind === "declined") {
    const why = oneLine(`${where}: reason`, reason);
    if (why.includes("]")) throw new Error(`${where}: the reason has a closing bracket, which would end the tag early; reword it or move the extra explanation to "detail"`);
    return `declined: ${why}`;
  }
  const id = oneLine(`${where}: ticket`, ticket);
  const tag = `filed ${id}`;
  if (dispositionOf(tag, tools) !== "filed") {
    throw new Error(`${where}: ticket ${JSON.stringify(id)} is not one ticket ID (a digit and only letters, digits and # . _ -${tools.length ? `, or ${tools.map((t) => `${t}:<id>`).join(" or ")}` : ""})`);
  }
  return tag;
}

const joined = (text, detail) => (detail === undefined ? text : `${text} (${oneLine("detail", detail)})`);

function table(rows) {
  const width = TABLE_HEAD.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const row = (cellsOf) => `| ${cellsOf.map((c, i) => c.padEnd(width[i])).join(" | ")} |`;
  return [row(TABLE_HEAD), `| ${width.map((w) => "-".repeat(w)).join(" | ")} |`, ...rows.map(row)];
}

// The shape of the JSON `build` reads. `--help` prints it.
const SHAPE = `{
  "format": "level" | "rounds"          optional, default "level"
  "level": "Small" | "Normal" | "Risky"   level format; leave it out to read it from git
  "fixChecks": [{ "agent", "model", "findings"?, "covers"?: [sha] } | { "notNeeded": "<why>" }]   level format
  "mergesReviewed": [sha]               level format, optional
  "ownerAllowed": [{ "n", "note" }]     optional: "Owner allowed fix check N" (level) or "round N" (rounds)
  "rounds": 1                           rounds format, default 1
  "reviewers": { "<reviewer>": "<model>" | "not needed" }   a reviewer left out is "not needed" (level) or an error (rounds)
  "findings": [{ "reviewer", "text", "disposition": "fixed"|"declined"|"filed",
                 "reason"? (declined), "ticket"? (filed), "detail"?, "model"? }]
                                        reviewer "Fix check" is a fix check finding (level format)
}`;
const TOP_KEYS = ["format", "level", "fixChecks", "mergesReviewed", "ownerAllowed", "rounds", "reviewers", "findings"];
const FINDING_KEYS = ["reviewer", "text", "disposition", "reason", "ticket", "detail", "model"];
const onlyKeys = (what, object, allowed) => {
  if (object === null || typeof object !== "object" || Array.isArray(object)) throw new Error(`${what} must be a JSON object`);
  const stray = Object.keys(object).find((k) => !allowed.includes(k));
  if (stray !== undefined) throw new Error(`${what} has an unknown key "${stray}"; the keys are: ${allowed.join(", ")}`);
};

// The `## Review` block for a plain object (the JSON the CLI reads, shaped as SHAPE).
// Throws an Error that says what to change. `expected` is review-level.mjs's
// result when git was read, and the block is then checked against it; without
// it the block is checked against its own level, so a level that disagrees with
// git is `lint`'s job.
export function buildRecord(input, { tools = [], expected } = {}) {
  checkTools(tools);
  onlyKeys("the input", input, TOP_KEYS);
  const format = input.format ?? "level";
  if (!FORMATS.includes(format)) throw new Error(`format must be ${FORMATS.map((f) => `"${f}"`).join(" or ")}, not ${JSON.stringify(input.format)}`);
  const models = new Map(Object.entries(input.reviewers ?? {}).map(([name, model]) => {
    const who = reviewerNamed(name);
    if (!who) throw new Error(`reviewers: "${name}" is not one of: ${REVIEWERS.join(", ")}`);
    return [who, String(model)];
  }));
  const found = new Map([...REVIEWERS, FIX_CHECK].map((r) => [r, []]));
  (input.findings ?? []).forEach((f, i) => {
    const where = `finding ${i + 1}`;
    onlyKeys(where, f, FINDING_KEYS);
    const who = findingAuthor(f.reviewer ?? "", format);
    if (!who) throw new Error(`${where}: reviewer ${JSON.stringify(f.reviewer)} is not one of: ${authorList(format)}`);
    if (f.model !== undefined && who !== FIX_CHECK) {
      if (models.has(who) && models.get(who) !== String(f.model)) throw new Error(`${where}: ${who} has two models, ${models.get(who)} and ${f.model}`);
      models.set(who, String(f.model));
    }
    const text = joined(oneLine(`${where}: text`, f.text), f.detail);
    found.get(who).push({ kind: f.disposition, line: `- ${who}: ${text} [${tagFor(f, where, tools)}]` });
  });
  const listOf = (what, value) => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error(`${what} must be a list`);
    return value;
  };
  const fixChecks = listOf("fixChecks", input.fixChecks);
  const allowedList = listOf("ownerAllowed", input.ownerAllowed);
  const merges = listOf("mergesReviewed", input.mergesReviewed);
  fixChecks.forEach((c, i) => onlyKeys(`fixChecks entry ${i + 1}`, c, ["agent", "model", "findings", "covers", "notNeeded"]));
  allowedList.forEach((a, i) => {
    onlyKeys(`ownerAllowed entry ${i + 1}`, a, ["n", "note"]);
    if (!Number.isInteger(a.n)) throw new Error(`ownerAllowed entry ${i + 1}: n must be a whole number`);
  });
  const out = ["## Review", ""];
  const rows = REVIEWERS.map((who) => {
    const list = found.get(who);
    const model = models.get(who) ?? (format === "level" && list.length === 0 ? "not needed" : null);
    if (model === null) throw new Error(`${who} has no model; add "${who}": "<model>" to reviewers, or a "model" on its findings${format === "rounds" ? " (the rounds format needs the model every reviewer ran on, not \"not needed\")" : ""}`);
    const count = KINDS.map((k) => [list.filter((f) => f.kind === k).length, k]).filter(([n]) => n > 0);
    return [who, model, String(list.length), count.length ? count.map(([n, k]) => `${n} ${k}`).join(", ") : "none"];
  });
  const allowedLines = (what) => allowedList.map(({ n, note }) => `Owner allowed ${what} ${n}: ${oneLine(`ownerAllowed ${n} note`, note)}`);
  if (format === "rounds") {
    out.push(`Rounds: ${input.rounds ?? 1}`, ...allowedLines("round"));
  } else {
    const level = input.level ?? expected?.level;
    if (!LEVEL_NAMES.includes(level)) throw new Error(`level must be one of ${LEVEL_NAMES.join(", ")}, not ${JSON.stringify(level)}; run review-level.mjs --explain, or leave it out to read it from git`);
    out.push(`Level: ${level}`);
    const checks = fixChecks;
    if (checks.length === 0) throw new Error('fixChecks is empty; give { "agent", "model" } or { "notNeeded": "<why>" }');
    const own = found.get(FIX_CHECK).length;
    for (const check of checks) {
      if (check.notNeeded !== undefined) {
        out.push(`Fix check: not needed: ${oneLine("fixChecks notNeeded", check.notNeeded)}`);
        continue;
      }
      const n = check.findings ?? (checks.length === 1 ? own : undefined);
      if (!Number.isInteger(n)) throw new Error("fixChecks: with more than one line, each needs its own integer \"findings\"");
      const covers = listOf("fixChecks covers", check.covers).map((sha) => `, covers ${sha}`).join("");
      out.push(`Fix check: ${check.agent}, ${check.model}, ${n} ${n === 1 ? "finding" : "findings"}${covers}`);
    }
    if (merges.length) out.push(`Merges reviewed: ${merges.join(", ")}`);
    out.push(...allowedLines("fix check"));
  }
  out.push("", ...table(rows), "");
  for (const who of [...REVIEWERS, FIX_CHECK]) out.push(...found.get(who).map((f) => f.line));
  const block = `${out.join("\n").replace(/\n+$/, "")}\n`;
  // The writer checks its own output with the reader's rules.
  const problems = recordProblems(block, expected ? () => expected : () => selfExpected(block), { format, tools });
  if (problems.length) throw new Error(`the record would not pass:\n${problems.map((p) => `- ${p}`).join("\n")}`);
  return block;
}

// -------------------------------------------------------------- the CLI

const USAGE = `usage:
  review-record.mjs build <findings.json | -> [--ticket-tool <name>]... [--head <ref>] [--base <ref>]
  review-record.mjs lint <body-file | -> [--format level|rounds] [--ticket-tool <name>]... [--head <ref>] [--base <ref>] [--structure-only]
  review-record.mjs --help

exit codes: 0 ok, 1 the record has problems (or the findings cannot make a record), 2 a usage error
findings.json is shaped like this:
${SHAPE}`;

// A bad command line. Anything else that throws is a problem with the data, and exits 1.
class UsageError extends Error {}

function parseArgs(args, command) {
  const opts = { tools: [], flags: new Set(), values: new Map(), files: [] };
  const lintOnly = ["--format", "--structure-only"];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (command === "build" && lintOnly.includes(a)) throw new UsageError(`${a} is for lint; build takes the format from the JSON`);
    if (["--ticket-tool", "--format", "--head", "--base"].includes(a)) {
      const value = args[i + 1];
      if (value === undefined || value.startsWith("--")) throw new UsageError(`${a} needs a value`);
      if (["--head", "--base"].includes(a) && value.startsWith("-")) throw new UsageError(`${a} ${value}: a ref cannot start with a dash`);
      if (a === "--ticket-tool") opts.tools.push(value);
      else opts.values.set(a, value);
      i++;
    } else if (a === "--structure-only") opts.flags.add(a);
    else if (a.startsWith("--")) throw new UsageError(`unknown option ${a}`);
    else opts.files.push(a);
  }
  if (opts.files.length !== 1) throw new UsageError("give one file to read, or - to read standard input");
  const format = opts.values.get("--format");
  if (format !== undefined && !FORMATS.includes(format)) throw new UsageError(`--format is level or rounds, not ${format}`);
  try {
    checkTools(opts.tools);
  } catch (error) {
    throw new UsageError(`--ticket-tool: ${error.message}`);
  }
  return opts;
}

const readInput = (file) => {
  try {
    return fs.readFileSync(file === "-" ? 0 : file, "utf8");
  } catch (error) {
    throw new UsageError(`cannot read ${file}: ${error.code ?? error.message}`);
  }
};

// The level review-level.mjs gives for the branch, as the hook reads it.
async function gitLevelResult(opts) {
  const levels = await import("./review-level.mjs");
  const cwd = process.cwd();
  return levels.headLevel(cwd, opts.values.get("--head") ?? "HEAD", opts.values.get("--base") ?? levels.defaultBase(cwd));
}

async function main(argv) {
  if (["--help", "-h"].includes(argv[0])) {
    console.log(USAGE);
    return 0;
  }
  const [command, ...rest] = argv;
  if (!["build", "lint"].includes(command)) throw new UsageError(`unknown command "${command ?? ""}"; use build or lint`);
  const opts = parseArgs(rest, command);
  const text = readInput(opts.files[0]);
  if (command === "build") {
    let input;
    try {
      input = JSON.parse(text);
    } catch (error) {
      throw new Error(`${opts.files[0]} is not valid JSON: ${error.message}`);
    }
    // The level is read from git only when the JSON leaves it out, and the block is then checked against all of git's answer.
    const needsGit = input !== null && typeof input === "object" && (input.format ?? "level") === "level" && input.level === undefined;
    process.stdout.write(buildRecord(input, { tools: opts.tools, expected: needsGit ? await gitLevelResult(opts) : undefined }));
    return 0;
  }
  const format = opts.values.get("--format") ?? detectFormat(text).format;
  let expect;
  if (format === "level" && !opts.flags.has("--structure-only")) {
    // Read the level once, as the hook does; a failure refuses, like the hook.
    let result;
    let failure;
    try {
      result = await gitLevelResult(opts);
    } catch (error) {
      failure = error;
    }
    expect = () => {
      if (failure) throw new Error(`${failure.message}. Run from the branch's worktree after git fetch, or pass --structure-only to check only the record's own shape`);
      return result;
    };
  }
  const { format: used, problems } = lintBody(text, { format, tools: opts.tools, expect });
  for (const { line, text: what } of problems) console.error(`${opts.files[0]}:${line}: ${what}`);
  if (problems.length === 0) console.log(`ok: the Review record is complete (${used} format)`);
  return problems.length ? 1 : 0;
}

const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
};
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  }, (error) => {
    const usage = error instanceof UsageError;
    console.error(`review-record: ${error.message}${usage ? `\n${USAGE}` : ""}`);
    process.exitCode = usage ? 2 : 1;
  });
}
