#!/usr/bin/env node
// Picks a PR's review level from its diff (docs/agents/review-gate.md):
// Small, Normal or Risky. The review gate hook runs the same code on the PR
// head, so the level in the `## Review` record must be this script's level.
//
//   node scripts/review-level.mjs --explain [<head>] [--base <ref>]
//
// <head> defaults to HEAD and --base to origin's default branch (origin/main
// when origin/HEAD is not set). It reads
// `git diff --numstat --no-renames <base>...<head>` and prints one level.
// --explain also prints the reviewers the level needs, the fix check agent
// and why.
//
// When it is unsure (an empty diff, a binary file, a line it cannot read) it
// picks the higher level. No dependencies. Installed by setup-agentic-workflow.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const LEVELS = ["Small", "Normal", "Risky"];
// A Small diff changes fewer lines than this, added and deleted together.
export const SMALL_LINES = 50;
// The base when origin/HEAD does not name one.
export const DEFAULT_BASE = "origin/main";

const baseName = (p) => p.slice(p.lastIndexOf("/") + 1);
const extOf = (name) => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "");

// A plugin manifest folder. A change there is Risky unless it only bumps versions.
const MANIFEST = (p) => /(^|\/)\.claude-plugin\//.test(p);
const MANIFEST_CLASS = "plugin manifest";

// Paths that make a PR Risky, each with the name the reasons give it.
// Each test gets the lowercase path and its file name.
const SENSITIVE = [
  [MANIFEST_CLASS, (p) => MANIFEST(p)],
  ["hook script", (p, name) => /(^|\/)(\.husky|\.githooks|hooks)\//.test(p) || name.includes("hook")],
  ["review gate", (p, name) => name.startsWith("review-gate")],
  ["review level script", (p, name) => name.includes("review-level")],
  [".claude/", (p) => /(^|\/)\.claude\//.test(p)],
  [".github/", (p) => /(^|\/)\.github\//.test(p)],
  ["settings", (p, name) => name.includes("settings")],
  ["auth", (p) => /auth|login|passw|credential|session|token|permission/.test(p)],
  ["secrets", (p) => /secret|(^|\/)\.env|\.pem$|\.key$|\.p12$|id_rsa|keystore/.test(p)],
  ["dependencies", (p, name) => DEPENDENCY_FILES.has(name) || /^requirements.*\.txt$|\.gemspec$/.test(name)
    || /(^|\/)(node_modules|vendor)\//.test(p)],
  ["CI", (p, name) => CI_FILES.has(name) || name.startsWith("docker-compose")
    || /(^|\/)(\.circleci|\.buildkite|\.gitlab)\//.test(p)],
  ["tool config", (p, name) => TOOL_FILES.has(name) || /(^|\/)\.devcontainer\//.test(p)
    || /(^|\/)\.vscode\/(tasks|launch)\.json$/.test(p)],
];
const DEPENDENCY_FILES = new Set(["package.json", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock",
  "pnpm-lock.yaml", "pnpm-workspace.yaml", "bun.lockb", "bun.lock", ".npmrc", ".yarnrc", ".yarnrc.yml",
  "pyproject.toml", "poetry.lock", "pipfile", "pipfile.lock", "uv.lock", "setup.py", "setup.cfg", "gemfile",
  "gemfile.lock", "go.mod", "go.sum", "cargo.toml", "cargo.lock", "composer.json", "composer.lock", "podfile",
  "podfile.lock", "pom.xml", "build.gradle", "build.gradle.kts", "settings.gradle", ".gitmodules"]);
const CI_FILES = new Set([".gitlab-ci.yml", ".travis.yml", "jenkinsfile", "azure-pipelines.yml",
  "bitbucket-pipelines.yml", "dockerfile", "makefile", ".pre-commit-config.yaml"]);
// Files that make tools run code or fetch it: MCP servers, git filters.
const TOOL_FILES = new Set([".mcp.json", ".gitattributes"]);
// Agent rules: a wording change here changes what agents do.
const AGENT_RULE = (p, name) => /^plugins\/[^/]+\/(agents|skills|coordinator|commands|output-styles)\/|^docs\/agents\//.test(p)
  || ["agents.md", "claude.md"].includes(name);
// Docs people install or report from: never Small.
const KEY_DOC = (name) => name === "readme.md" || name === "security.md";
const DOC_EXTS = new Set(["md", "mdx", "markdown", "txt", "rst", "adoc"]);
// A test is a file named as one; other files in a test folder (fixtures,
// conftest.py, setup scripts) are code.
const TEST = (name) => /^test_.*\.py$|_test\.(py|go|rb)$|_spec\.rb$|\.(test|spec)\.[cm]?[jt]sx?$/.test(name);
const UI_EXTS = new Set(["html", "htm", "css", "scss", "sass", "less", "styl", "jsx", "tsx", "vue", "svelte",
  "astro", "erb", "hbs", "ejs", "njk", "liquid", "twig", "xib", "storyboard", "xaml", "svg", "png", "jpg", "jpeg",
  "gif", "webp", "ico"]);

// What one path is: { sensitive: every sensitive class it is in, agentRule, keyDoc, doc, test, ui, screenshot }.
export function classifyPath(path) {
  const p = path.toLowerCase();
  const name = baseName(p);
  return {
    sensitive: SENSITIVE.filter(([, test]) => test(p, name)).map(([cls]) => cls),
    agentRule: AGENT_RULE(p, name),
    keyDoc: KEY_DOC(name),
    doc: DOC_EXTS.has(extOf(name)),
    test: TEST(name),
    ui: UI_EXTS.has(extOf(name)),
    // Needs before and after screenshots in the PR body (docs/agents/review-gate.md,
    // "Screenshots"): a UI file that is not a test and not under docs/.
    screenshot: UI_EXTS.has(extOf(name)) && !TEST(name) && !p.startsWith("docs/"),
  };
}

// `git diff --numstat` output (newline- or NUL-separated) as entries:
// { path, lines } with lines null for a binary file, or { unreadable }.
export function parseNumstat(text) {
  const records = text.includes("\0") ? text.split("\0") : text.split("\n");
  return records.filter((r) => r.trim() !== "").map((record) => {
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(record);
    if (!m) return { unreadable: record };
    return { path: m[3], lines: m[1] === "-" || m[2] === "-" ? null : Number(m[1]) + Number(m[2]) };
  });
}

// True only when a manifest's text before and after differs in nothing but
// release versions: plugin.json's own "version", and marketplace.json's
// top-level, metadata and plugin entry "version". A dependency's version,
// an added or deleted file, or text that is not JSON is never version-only.
export function versionOnly(path, before, after) {
  const name = baseName(path.toLowerCase());
  if (typeof before !== "string" || typeof after !== "string") return false;
  if (name !== "plugin.json" && name !== "marketplace.json") return false;
  const strip = (text) => {
    const json = JSON.parse(text);
    if (json === null || typeof json !== "object" || Array.isArray(json)) throw new Error("not an object");
    delete json.version;
    if (name === "marketplace.json") {
      if (json.metadata && typeof json.metadata === "object") delete json.metadata.version;
      if (!Array.isArray(json.plugins)) throw new Error("no plugins list");
      for (const entry of json.plugins) if (entry && typeof entry === "object") delete entry.version;
    }
    return JSON.stringify(json);
  };
  try {
    return strip(before) === strip(after);
  } catch {
    return false;
  }
}

// The level for a diff: { level, reasons, required, fixCheck, screenshotPaths }.
// screenshotPaths lists the UI files that need before and after screenshots in
// the PR body; none means the script does not require them. diff is
// numstat text or parseNumstat() entries. required maps each reviewer the
// level needs to the weakest model it may run on; fixCheck is { agent, model }.
// bumps holds the manifest paths versionOnly() found to be a version bump only.
export function levelOf(diff, bumps = new Set()) {
  const entries = Array.isArray(diff) ? diff : parseNumstat(diff);
  const reasons = [];
  let rank = 0;
  const atLeast = (level, why) => {
    rank = Math.max(rank, LEVELS.indexOf(level));
    reasons.push(`${level}: ${why}`);
  };
  if (entries.length === 0) atLeast("Normal", "the diff is empty, so the script is unsure");
  let total = 0;
  const has = { nonTest: false, nonDoc: false, agentRule: false, ui: false };
  const shot = [];
  for (const entry of entries) {
    if (entry.unreadable !== undefined) {
      atLeast("Risky", `cannot read the diff line ${JSON.stringify(entry.unreadable)}`);
      continue;
    }
    const where = JSON.stringify(entry.path);
    if (/[\x00-\x1f\x7f]/.test(entry.path)) atLeast("Risky", `${where} has a control character in its name`);
    const kind = classifyPath(entry.path);
    const classes = bumps.has(entry.path) ? kind.sensitive.filter((c) => c !== MANIFEST_CLASS) : kind.sensitive;
    if (classes.length) atLeast("Risky", `${where} is a sensitive path (${classes.join(", ")})`);
    else if (classes.length < kind.sensitive.length) atLeast("Normal", `${where} only bumps a version`);
    if (kind.agentRule) atLeast("Normal", `${where} is an agent rule`);
    if (kind.keyDoc) atLeast("Normal", `${where} is a README or SECURITY file`);
    if (!kind.doc && !kind.test) atLeast("Normal", `${where} is not docs or tests`);
    if (entry.lines === null) atLeast("Normal", `${where} is binary, so its lines cannot be counted`);
    else total += entry.lines;
    has.nonTest ||= !kind.test;
    has.nonDoc ||= !kind.doc;
    has.agentRule ||= kind.agentRule;
    has.ui ||= kind.ui;
    if (kind.screenshot) shot.push(entry.path);
  }
  if (total >= SMALL_LINES) atLeast("Normal", `${total} changed lines, ${SMALL_LINES} or more`);
  const level = LEVELS[rank];
  return { level, reasons, ...reviewersFor(level, has), screenshotPaths: shot };
}

// The reviewers a level needs, with the weakest model each may run on, and
// the fix check: { required, fixCheck: { agent, model } }.
// The spec critic is the main reviewer. Correctness needs a code or test file
// (nonDoc); copy needs user-facing text (nonTest); design needs UI or an agent
// rule; accessibility needs UI. Copy, design and accessibility run on Sonnet
// at any level. Risky needs its full set whatever changed.
// The review gate hook asks for security-critic as the fix check instead
// when a security critic finding was fixed.
export function reviewersFor(level, { nonTest = false, nonDoc = false, agentRule = false, ui = false } = {}) {
  const fixAgent = nonDoc ? "correctness-critic" : "spec-critic";
  if (level === "Small") return { required: { "Spec critic": "Sonnet" }, fixCheck: { agent: fixAgent, model: "Sonnet" } };
  const required = { "Spec critic": "Opus" };
  if (nonDoc) required["Correctness critic"] = "Opus";
  if (nonTest) required["Copy critic"] = "Sonnet";
  if (ui || agentRule) required["Design critic"] = "Sonnet";
  if (ui) required["Accessibility critic"] = "Sonnet";
  if (level === "Risky") {
    Object.assign(required, { Thermonuclear: "Opus", "Security critic": "Opus", "Correctness critic": "Opus" });
  }
  return { required, fixCheck: { agent: fixAgent, model: level === "Risky" ? "Opus" : "Sonnet" } };
}

const gitText = (cwd, args) => execFileSync("git", ["-C", cwd, ...args], {
  encoding: "utf8",
  timeout: 15000,
  stdio: ["ignore", "pipe", "pipe"],
  maxBuffer: 64 * 1024 * 1024,
});
// A file's text at a commit, or null when git cannot give it (added or deleted).
const textAt = (cwd, commit, path) => {
  try {
    return gitText(cwd, ["show", `${commit}:${path}`]);
  } catch {
    return null;
  }
};

// origin's default branch as a ref (origin/HEAD), else DEFAULT_BASE.
export function defaultBase(cwd) {
  try {
    const ref = gitText(cwd, ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"]).trim();
    return ref.startsWith("refs/remotes/") ? ref.slice("refs/remotes/".length) : DEFAULT_BASE;
  } catch {
    return DEFAULT_BASE;
  }
}

// The diff of head against base, read with git in cwd: { entries, bumps }.
// Throws when git fails.
export function diffAt(cwd, head, base) {
  let numstat;
  let fork;
  try {
    numstat = gitText(cwd, ["diff", "--numstat", "--no-renames", "-z", `${base}...${head}`]);
    fork = gitText(cwd, ["merge-base", base, head]).trim();
  } catch (error) {
    throw new Error(`cannot read the diff ${base}...${head} for the review level (fetch it first): ${String(error.stderr ?? error.message).trim()}`);
  }
  const entries = parseNumstat(numstat);
  // The three-dot diff is from the merge base, so compare the manifests there.
  const bumps = new Set(entries
    .filter((e) => e.path && MANIFEST(e.path.toLowerCase()))
    .filter((e) => versionOnly(e.path, textAt(cwd, fork, e.path), textAt(cwd, head, e.path)))
    .map((e) => e.path));
  return { entries, bumps };
}

// The level of head against base (origin's default branch when not given).
export function headLevel(cwd, head = "HEAD", base = defaultBase(cwd)) {
  const { entries, bumps } = diffAt(cwd, head, base);
  return levelOf(entries, bumps);
}

function main(args) {
  const explain = args.includes("--explain");
  const at = args.indexOf("--base");
  if (at !== -1 && !args[at + 1]) throw new Error("--base needs a ref");
  const heads = args.filter((a, i) => !a.startsWith("--") && (at === -1 || i !== at + 1));
  if (heads.length > 1) throw new Error(`give at most one head, not ${heads.join(" ")}`);
  const cwd = process.cwd();
  const result = headLevel(cwd, heads[0] ?? "HEAD", at === -1 ? defaultBase(cwd) : args[at + 1]);
  console.log(result.level);
  if (!explain) return;
  for (const [who, model] of Object.entries(result.required)) console.log(`needs: ${who} on ${model} or stronger`);
  const { agent, model } = result.fixCheck;
  console.log(`fix check: ${agent} on ${model} or stronger (security-critic instead when a security critic finding was fixed; Opus on a fix check line that ends ', covers <sha>' with a sha from the Merges reviewed line, and on every fix check line unless those lines cover every sha there)`);
  console.log(result.screenshotPaths.length > 0
    ? `screenshots: needed, the diff changes UI (${result.screenshotPaths.slice(0, 3).join(", ")}); see "Screenshots" in docs/agents/review-gate.md`
    : "screenshots: not needed by the script (a front-end change it cannot see still needs them)");
  for (const reason of result.reasons) console.log(`why: ${reason}`);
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
    process.stderr.write(`review-level: ${error.message}\n`);
    process.exitCode = 2;
  }
}
