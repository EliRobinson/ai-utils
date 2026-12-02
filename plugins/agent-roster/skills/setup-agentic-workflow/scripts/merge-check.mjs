#!/usr/bin/env node
// Runs the checks of "Merging" steps 1 to 3 in the coordinator prompt and
// prints one line per check, then the merge command for the coordinator to run.
//
//   node scripts/merge-check.mjs --pr N --sha <approved head sha> --worktree <abs path> --repo owner/name
//
// Read-only apart from `git fetch origin`: it never takes the merge lock,
// merges, pushes, switches or deletes anything. It reads the merge style and
// policy from origin/main only, as docs/agents/git-workflow.md says, and the PR
// from `gh pr view`. Each check prints `ok  `, `FAIL` or `skip` and its name.
// Exit 0 only when every check passes, 1 when one fails, 2 on a usage error.
// The coordinator then runs the printed `gh pr merge` command itself, so every
// permission rule and hook still sees it. It does not run the full test gate,
// and under `auto` it does not run the "What `auto` never covers" checks: the
// coordinator prompt keeps both. cleanup-check.mjs imports its helpers. No
// dependencies. Installed by setup-agentic-workflow.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const MERGE_STYLES = ["merge", "squash", "rebase"];
const HEX40 = /^[0-9a-f]{40}$/;
const SAFE_BRANCH = /^[A-Za-z0-9._/-]+$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PR_NUMBER = /^[1-9][0-9]*$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
// The flags no printed command may carry.
export const FORBIDDEN_FLAGS = ["--force", "-D", "-f", "--admin"];

// The git subcommands the scripts may run. Anything else is refused before it
// runs, so a mistake cannot write: `fetch` is the one that changes a ref.
const READ_ONLY_GIT = new Set(["fetch", "show", "ls-tree", "rev-parse", "rev-list", "log", "status", "ls-remote",
  "cat-file"]);

export const isSha = (value) => typeof value === "string" && HEX40.test(value);
export const isPrNumber = (value) => typeof value === "string" && PR_NUMBER.test(value);
export const isRepo = (value) => typeof value === "string" && REPO.test(value);
// C2: a branch name safe to put in a command, in single quotes.
export const branchProblem = (name, base) => {
  if (typeof name !== "string" || !SAFE_BRANCH.test(name)) return "has a character other than letters, digits and . _ / -";
  if (name.startsWith("-")) return "starts with -";
  if (name === "main" || name === base) return `is ${name}, the base branch`;
  return null;
};
// C2: an absolute path safe to put in a command, in single quotes.
export const pathProblem = (p) => {
  if (typeof p !== "string" || p === "") return "is empty";
  if (!path.isAbsolute(p)) return "is not an absolute path";
  if (p.includes("'")) return "has a ' in it";
  if (CONTROL.test(p)) return "has a newline or other control character in it";
  return null;
};

// A git runner for one folder. Every value is its own argument; no shell.
export function makeGit(dir) {
  return (args) => {
    const allowed = READ_ONLY_GIT.has(args[0]) || (args[0] === "worktree" && args[1] === "list");
    if (!allowed) throw new Error(`refused to run git ${args[0]}: the check scripts only read`);
    const run = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" });
    return { code: run.status ?? 1, out: run.stdout ?? "", err: (run.stderr ?? "") + (run.error ? run.error.message : "") };
  };
}

// The real gh, for `gh pr view` only.
export function realGh(args) {
  if (args[0] !== "pr" || args[1] !== "view") throw new Error(`refused to run gh ${args.slice(0, 2).join(" ")}: the check scripts only read`);
  const run = spawnSync("gh", args, { encoding: "utf8" });
  return { code: run.status ?? 1, out: run.stdout ?? "", err: (run.stderr ?? "") + (run.error ? run.error.message : "") };
}

// `gh pr view N -R repo --json <fields>`, parsed, or { error }.
export function viewPr(gh, pr, repo, fields) {
  const run = gh(["pr", "view", pr, "-R", repo, "--json", fields]);
  if (run.code !== 0) return { error: `gh pr view failed: ${firstLine(run.err) || `exit ${run.code}`}` };
  try {
    return { pr: JSON.parse(run.out) };
  } catch {
    return { error: "gh pr view printed no JSON" };
  }
}

export const firstLine = (text) => (text ?? "").trim().split("\n")[0] ?? "";

// Throws when a printed command has a flag no command may carry.
export function assertSafeCommand(command) {
  const words = command.split(/\s+/);
  const bad = FORBIDDEN_FLAGS.find((flag) => words.includes(flag));
  if (bad) throw new Error(`refused to print a command with ${bad}: ${command}`);
  return command;
}

// One check's result: ok true (pass), false (fail) or null (skipped).
export const pass = (name, detail = "") => ({ name, ok: true, detail });
export const failed = (name, detail) => ({ name, ok: false, detail });
export const skipped = (name, detail) => ({ name, ok: null, detail });
export const info = (name, detail) => ({ name, ok: "info", detail });
const LABEL = new Map([[true, "ok  "], [false, "FAIL"], [null, "skip"], ["info", "info"]]);
export const formatCheck = ({ name, ok, detail }) => `${LABEL.get(ok)} ${name}${detail ? `: ${detail}` : ""}`;
export const allPass = (checks) => checks.every((c) => c.ok !== false);

// A file as it is on origin/main, following a symlink in the tree (up to 5).
// null when it is not there.
export function showOnMain(git, file) {
  let at = file;
  for (let hops = 0; hops < 5; hops += 1) {
    const listed = git(["ls-tree", "origin/main", "--", at]);
    if (listed.code !== 0 || listed.out.trim() === "") return null;
    const shown = git(["show", `origin/main:${at}`]);
    if (shown.code !== 0) return null;
    if (!listed.out.startsWith("120000 ")) return shown.out;
    at = path.posix.normalize(path.posix.join(path.posix.dirname(at), shown.out.trim()));
    if (at.startsWith("../") || path.posix.isAbsolute(at)) return null;
  }
  return null;
}

// The one `- **<name>:** `value`` line in git-workflow.md, or null.
const settingLine = (name, text) => {
  const found = [...(text ?? "").matchAll(new RegExp(`^- \\*\\*${name}:\\*\\* \`([^\`]*)\`$`, "gm"))];
  return found.length === 1 ? found[0][1] : null;
};

// The merge policy, as git-workflow.md's "How the coordinator reads it" says:
// `auto` only when each file has exactly one policy line and both say `auto`.
export function mergePolicy(workflow, agentsMd) {
  const line = settingLine("Merge policy", workflow);
  const named = [...(agentsMd ?? "").matchAll(/Merge policy: (\w+)\./gi)].map((m) => m[1].toLowerCase());
  return line === "auto" && named.length === 1 && named[0] === "auto" ? "auto" : "ask";
}

// One status check rolled up on the PR head: "pass", "pending" or "fail".
const PASSING = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);
export function checkState(item) {
  if (item.__typename === "StatusContext") {
    if (item.state === "SUCCESS") return "pass";
    return item.state === "PENDING" || item.state === "EXPECTED" ? "pending" : "fail";
  }
  if (item.status !== "COMPLETED") return "pending";
  return PASSING.has(item.conclusion) ? "pass" : "fail";
}
const checkName = (item) => item.name ?? item.context ?? "unnamed";

function ciCheck(git, rollup) {
  const NAME = "CI checks";
  const workflows = git(["ls-tree", "-d", "origin/main", "--", ".github/workflows"]);
  if (workflows.code !== 0) return failed(NAME, `cannot read origin/main: ${firstLine(workflows.err)}`);
  if (workflows.out.trim() === "") return pass(NAME, "origin/main has no .github/workflows, so none are needed");
  if (!Array.isArray(rollup) || rollup.length === 0) return failed(NAME, "no checks reported, which is not a pass");
  const by = (state) => rollup.filter((item) => checkState(item) === state).map(checkName);
  if (by("fail").length) return failed(NAME, `failed: ${by("fail").join(", ")}`);
  if (by("pending").length) return failed(NAME, `still running: ${by("pending").join(", ")}; wait and run this again`);
  return pass(NAME, `${rollup.length} passed on the PR head`);
}

// The `Merges reviewed:` line's shas (7 to 40 hex characters each).
const reviewedMerges = (body) => {
  const line = (body ?? "").split(/\r?\n/).find((l) => /merges reviewed:/i.test(l)) ?? "";
  return line.toLowerCase().match(/\b[0-9a-f]{7,40}\b/g) ?? [];
};

function mergeCommitsCheck(git, sha, body) {
  const NAME = "merge commits";
  const merges = git(["log", "--merges", "--format=%H", `origin/main..${sha}`]);
  if (merges.code !== 0) return failed(NAME, `git log failed: ${firstLine(merges.err)}`);
  const list = merges.out.split("\n").filter(Boolean);
  if (list.length === 0) return pass(NAME, "none on the branch");
  const named = reviewedMerges(body);
  const unclean = list.filter((m) => {
    if (named.some((s) => m.startsWith(s))) return false;
    const diff = git(["show", "--remerge-diff", "--format=", m]);
    return diff.code !== 0 || diff.out.trim() !== "";
  });
  if (unclean.length) {
    return failed(NAME, `${unclean.join(", ")} not clean and not on the record's \`Merges reviewed:\` line; `
      + "have pr-finisher run the fix check on it, as docs/agents/review-gate.md says");
  }
  return pass(NAME, `${list.length} merge commit(s), each clean or reviewed`);
}

// Runs every check. Returns { checks, command }: command is the merge command
// when every check passed, else null.
export function mergeCheck({ pr, sha, worktree, repo }, { gh = realGh, git = makeGit(worktree) } = {}) {
  const checks = [];
  const fetch = git(["fetch", "origin"]);
  checks.push(fetch.code === 0 ? pass("fetch origin") : failed("fetch origin", firstLine(fetch.err)));

  const workflow = showOnMain(git, "docs/agents/git-workflow.md");
  const style = settingLine("Merge style", workflow);
  checks.push(MERGE_STYLES.includes(style)
    ? pass("merge style", `${style}, from origin/main`)
    : failed("merge style", "origin/main's docs/agents/git-workflow.md has no single valid `Merge style` line; "
      + "find the style as that file says, and ask the owner if its steps give no answer"));
  const policy = mergePolicy(workflow, showOnMain(git, "AGENTS.md"));
  checks.push(info("merge policy", policy === "auto"
    ? "auto, from origin/main; also run step 3's \"What `auto` never covers\" checks yourself"
    : "ask, from origin/main; merge only after the owner types \"merge N\" in chat"));

  const view = viewPr(gh, pr, repo, "state,mergeable,headRefOid,headRefName,body,statusCheckRollup");
  const data = view.pr;
  checks.push(view.error ? failed("PR view", view.error) : pass("PR view"));
  const needsPr = (name, test) => (data ? test() : skipped(name, "needs the PR view"));
  checks.push(needsPr("PR open", () => (data.state === "OPEN" ? pass("PR open") : failed("PR open", `state is ${data.state}`))));
  checks.push(needsPr("PR mergeable", () => (data.mergeable === "MERGEABLE" ? pass("PR mergeable")
    : failed("PR mergeable", `GitHub says ${data.mergeable}${data.mergeable === "UNKNOWN" ? "; run this again in a minute" : ""}`))));
  checks.push(needsPr("PR head", () => (data.headRefOid === sha ? pass("PR head", "is the approved sha")
    : failed("PR head", `is ${data.headRefOid}, not the approved ${sha}`))));

  const local = git(["rev-parse", "HEAD"]);
  const localSha = local.out.trim();
  checks.push(local.code === 0 && localSha === sha ? pass("local head", "is the approved sha")
    : failed("local head", local.code === 0 ? `the worktree is at ${localSha}, not the approved ${sha}` : firstLine(local.err)));

  const known = git(["cat-file", "-e", `${sha}^{commit}`]).code === 0;
  if (!known) {
    checks.push(failed("behind origin/main", `${sha} is not in this clone; fetch the PR head first`));
    checks.push(skipped("merge commits", "needs the approved sha in this clone"));
  } else {
    const behind = git(["rev-list", "--count", `${sha}..origin/main`]);
    const count = behind.out.trim();
    checks.push(behind.code === 0 && count === "0" ? pass("behind origin/main", "0 commits")
      : failed("behind origin/main", behind.code === 0 ? `${count} commit(s) behind; have the item's agent catch up on the same branch` : firstLine(behind.err)));
    checks.push(mergeCommitsCheck(git, sha, data?.body));
  }

  checks.push(needsPr("review record", () => (/^## Review[ \t]*$/m.test(data.body ?? "") ? pass("review record", "the body has a `## Review` record; the review gate hook checks the rest")
    : failed("review record", "the PR body has no `## Review` record"))));
  checks.push(needsPr("CI checks", () => ciCheck(git, data.statusCheckRollup)));

  const command = allPass(checks)
    ? assertSafeCommand(`gh pr merge ${pr} --${style} --match-head-commit ${sha} -R ${repo}`)
    : null;
  return { checks, command };
}

// Parses `--name value` pairs. Throws on anything else.
export function parseArgs(argv, names) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i]?.replace(/^--/, "");
    if (!argv[i]?.startsWith("--") || !names.includes(name) || argv[i + 1] === undefined) {
      throw new Error(`unknown or incomplete argument ${argv[i]}`);
    }
    out[name] = argv[i + 1];
  }
  return out;
}

const USAGE = "usage: merge-check.mjs --pr N --sha <approved head sha> --worktree <abs path> --repo owner/name";

export function usageProblem({ pr, sha, worktree, repo }) {
  if (!isPrNumber(pr)) return "--pr must be a PR number";
  if (!isSha(sha)) return "--sha must be the full 40-character head sha";
  if (!isRepo(repo)) return "--repo must be owner/name";
  const bad = pathProblem(worktree);
  return bad ? `--worktree ${bad}` : null;
}

// Prints the result and returns the exit code.
export function printMergeCheck({ checks, command }, print = console.log) {
  for (const check of checks) print(formatCheck(check));
  const failures = checks.filter((c) => c.ok === false).length;
  if (command) {
    print("\nEvery check passed. Take the merge lock, then run this yourself:");
    print(command);
    return 0;
  }
  print(`\n${failures} check(s) failed. Do not merge. Stop and tell the owner, with the failing line.`);
  return 1;
}

export const runningAsScript = (url) => {
  const real = (p) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return p;
    }
  };
  return Boolean(process.argv[1]) && real(process.argv[1]) === real(fileURLToPath(url));
};

if (runningAsScript(import.meta.url)) {
  try {
    const args = parseArgs(process.argv.slice(2), ["pr", "sha", "worktree", "repo"]);
    const problem = usageProblem(args);
    if (problem) throw new Error(problem);
    process.exitCode = printMergeCheck(mergeCheck(args));
  } catch (error) {
    process.stderr.write(`merge-check: ${error.message}\n${USAGE}\n`);
    process.exitCode = 2;
  }
}
