#!/usr/bin/env node
// Picks a PR's review level from its diff (docs/agents/review-gate.md):
// Small, Normal or Risky. The review gate hook runs the same code on the PR
// head, so the level in the `## Review` record must be this script's level.
//
//   node scripts/review-level.mjs [<head>] [--base <ref>] [--explain]
//
// <head> defaults to HEAD and --base to origin/main. It reads
// `git diff --numstat --no-renames <base>...<head>` and prints one level.
// --explain also prints the reviewers the level needs and why.
//
// When it is unsure (an empty diff, a binary file, a line it cannot read) it
// picks the higher level. No dependencies. Installed by setup-agentic-workflow.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const LEVELS = ["Small", "Normal", "Risky"];
// A Small diff changes fewer lines than this, added and deleted together.
export const SMALL_LINES = 50;

const base = (p) => p.slice(p.lastIndexOf("/") + 1);
const ext = (p) => (base(p).includes(".") ? base(p).slice(base(p).lastIndexOf(".") + 1) : "");

// A plugin manifest folder. A change there is Risky unless it only bumps versions.
const MANIFEST = (p) => /(^|\/)\.claude-plugin\//.test(p);
const MANIFEST_CLASS = "plugin manifest";

// Paths that make a PR Risky, each with the name the reasons give it.
const SENSITIVE = [
  [MANIFEST_CLASS, MANIFEST],
  ["hook script", (p) => /(^|\/)(\.husky|\.githooks|hooks)\//.test(p) || base(p).includes("hook")],
  ["review gate", (p) => base(p).startsWith("review-gate")],
  ["review level script", (p) => base(p).includes("review-level")],
  [".claude/", (p) => /(^|\/)\.claude\//.test(p)],
  [".github/", (p) => /(^|\/)\.github\//.test(p)],
  ["settings", (p) => base(p).includes("settings")],
  ["auth", (p) => /auth|login|passw|credential|session|token|permission/.test(p)],
  ["secrets", (p) => /secret|(^|\/)\.env|\.pem$|\.key$|\.p12$|id_rsa|keystore/.test(p)],
  ["dependencies", (p) => DEPENDENCY_FILES.has(base(p)) || /^requirements.*\.txt$|\.gemspec$/.test(base(p))
    || /(^|\/)(node_modules|vendor)\//.test(p)],
  ["CI", (p) => CI_FILES.has(base(p)) || base(p).startsWith("docker-compose")
    || /(^|\/)(\.circleci|\.buildkite|\.gitlab)\//.test(p)],
];
const DEPENDENCY_FILES = new Set(["package.json", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock",
  "pnpm-lock.yaml", "pnpm-workspace.yaml", "bun.lockb", "bun.lock", ".npmrc", ".yarnrc", ".yarnrc.yml",
  "pyproject.toml", "poetry.lock", "pipfile", "pipfile.lock", "uv.lock", "setup.py", "setup.cfg", "gemfile",
  "gemfile.lock", "go.mod", "go.sum", "cargo.toml", "cargo.lock", "composer.json", "composer.lock", "podfile",
  "podfile.lock", "pom.xml", "build.gradle", "build.gradle.kts", "settings.gradle", ".gitmodules"]);
const CI_FILES = new Set([".gitlab-ci.yml", ".travis.yml", "jenkinsfile", "azure-pipelines.yml",
  "bitbucket-pipelines.yml", "dockerfile", "makefile", ".pre-commit-config.yaml"]);
// Agent rules: a wording change here changes what agents do.
const AGENT_RULE = (p) => /^plugins\/[^/]+\/(agents|skills|coordinator)\/|^docs\/agents\//.test(p)
  || ["agents.md", "claude.md"].includes(base(p));
const DOC_EXTS = new Set(["md", "mdx", "markdown", "txt", "rst", "adoc"]);
const TEST = (p) => /(^|\/)(tests?|__tests__|specs?)\//.test(p) || /^test_.*\.py$/.test(base(p))
  || /_test\.(py|go|rb)$|_spec\.rb$|\.(test|spec)\.[cm]?[jt]sx?$/.test(base(p));
const UI_EXTS = new Set(["html", "htm", "css", "scss", "sass", "less", "styl", "jsx", "tsx", "vue", "svelte",
  "astro", "erb", "hbs", "ejs", "njk", "liquid", "twig", "xib", "storyboard", "xaml", "svg", "png", "jpg", "jpeg",
  "gif", "webp", "ico"]);

// What one path is: { sensitive: every sensitive class it is in, agentRule, doc, test, ui }.
export function classifyPath(path) {
  const p = path.toLowerCase();
  return {
    sensitive: SENSITIVE.filter(([, test]) => test(p)).map(([name]) => name),
    agentRule: AGENT_RULE(p),
    doc: DOC_EXTS.has(ext(p)),
    test: TEST(p),
    ui: UI_EXTS.has(ext(p)),
  };
}

// `git diff --numstat` output (newline- or NUL-separated) as entries:
// { path, lines } with lines null for a binary file, or { unreadable }.
export function parseNumstat(text) {
  const records = text.includes("\0") ? text.split("\0") : text.split("\n");
  return records.filter((r) => r.trim() !== "").map((record) => {
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(record);
    if (!m) return { unreadable: record };
    return { path: m[3], lines: m[1] === "-" || m[2] === "-" ? null : Number(m[1]) + Number(m[2]) };
  });
}

// True only when a manifest's text before and after differs in nothing but
// release versions: plugin.json's own "version", and marketplace.json's
// top-level, metadata and plugin entry "version". A dependency's version,
// an added or deleted file, or text that is not JSON is never version-only.
export function versionOnly(path, before, after) {
  const name = base(path.toLowerCase());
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

// The level for a numstat diff: { level, reasons, required, fixCheck }.
// required maps each reviewer the level needs to the weakest model it may run on;
// fixCheck is the weakest model for the fix check. bumps holds the manifest
// paths whose change versionOnly() found to be a version bump only.
export function levelOf(numstat, bumps = new Set()) {
  const entries = parseNumstat(numstat);
  const reasons = [];
  let rank = 0;
  const atLeast = (level, why) => {
    rank = Math.max(rank, LEVELS.indexOf(level));
    reasons.push(`${level}: ${why}`);
  };
  if (entries.length === 0) atLeast("Normal", "the diff is empty, so the script is unsure");
  let total = 0;
  let text = false;
  let code = false;
  let ui = false;
  for (const entry of entries) {
    if (entry.unreadable !== undefined) {
      atLeast("Risky", `cannot read the diff line ${JSON.stringify(entry.unreadable)}`);
      continue;
    }
    const kind = classifyPath(entry.path);
    const bumpOnly = bumps.has(entry.path) && kind.sensitive.length === 1 && kind.sensitive[0] === MANIFEST_CLASS;
    if (bumpOnly) atLeast("Normal", `${entry.path} only bumps a version`);
    else if (kind.sensitive.length) atLeast("Risky", `${entry.path} is a sensitive path (${kind.sensitive.join(", ")})`);
    if (kind.agentRule) atLeast("Normal", `${entry.path} is an agent rule`);
    if (!kind.doc && !kind.test) atLeast("Normal", `${entry.path} is not docs or tests`);
    if (entry.lines === null) atLeast("Normal", `${entry.path} is binary, so its lines cannot be counted`);
    else total += entry.lines;
    text ||= !kind.test;
    code ||= !kind.doc;
    ui ||= kind.ui;
  }
  if (total >= SMALL_LINES) atLeast("Normal", `${total} changed lines, ${SMALL_LINES} or more`);
  const level = LEVELS[rank];
  return { level, reasons, ...reviewersFor(level, { text, code, ui }) };
}

// The reviewers a level needs, with the weakest model each may run on.
// The spec critic is the main reviewer. Correctness needs a code or test file
// (any file but docs); copy needs user-facing text (any file but a test);
// design and accessibility need UI. Risky needs its full set whatever changed.
export function reviewersFor(level, { text, code, ui }) {
  if (level === "Small") return { required: { "Spec critic": "Sonnet" }, fixCheck: "Sonnet" };
  const required = { "Spec critic": "Opus" };
  if (code) required["Correctness critic"] = "Opus";
  if (text) required["Copy critic"] = "Sonnet";
  if (ui) Object.assign(required, { "Design critic": "Sonnet", "Accessibility critic": "Sonnet" });
  if (level === "Risky") {
    Object.assign(required, { Thermonuclear: "Opus", "Security critic": "Opus", "Correctness critic": "Opus" });
  }
  return { required, fixCheck: level === "Risky" ? "Opus" : "Sonnet" };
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

// The level of head against base, read with git in cwd. Throws when git fails.
export function headLevel(cwd, head = "HEAD", baseRef = "origin/main") {
  let numstat;
  let fork;
  try {
    numstat = gitText(cwd, ["diff", "--numstat", "--no-renames", "-z", `${baseRef}...${head}`]);
    fork = gitText(cwd, ["merge-base", baseRef, head]).trim();
  } catch (error) {
    throw new Error(`cannot read the diff ${baseRef}...${head} for the review level (fetch it first): ${String(error.stderr ?? error.message).trim()}`);
  }
  // The three-dot diff is from the merge base, so compare the manifests there.
  const bumps = new Set(parseNumstat(numstat)
    .filter((e) => e.path && MANIFEST(e.path.toLowerCase()))
    .filter((e) => versionOnly(e.path, textAt(cwd, fork, e.path), textAt(cwd, head, e.path)))
    .map((e) => e.path));
  return levelOf(numstat, bumps);
}

function main(args) {
  const explain = args.includes("--explain");
  const at = args.indexOf("--base");
  const baseRef = at === -1 ? "origin/main" : args[at + 1];
  if (!baseRef) throw new Error("--base needs a ref");
  const heads = args.filter((a, i) => !a.startsWith("--") && (at === -1 || i !== at + 1));
  if (heads.length > 1) throw new Error(`give at most one head, not ${heads.join(" ")}`);
  const head = heads[0] ?? "HEAD";
  const result = headLevel(process.cwd(), head, baseRef);
  console.log(result.level);
  if (!explain) return;
  for (const [who, model] of Object.entries(result.required)) console.log(`needs: ${who} on ${model} or stronger`);
  console.log(`fix check: on ${result.fixCheck} or stronger, by an agent that made none of the fixes`);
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
