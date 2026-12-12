#!/usr/bin/env node
// Runs checks C1 to C6 of "Cleanup after a merge" in the coordinator prompt and
// prints one line per check. When every check passes, it prints the delete
// commands D1 to D5, in order, for the coordinator to run one at a time.
//
//   node scripts/cleanup-check.mjs --pr N --branch <registry row's branch> --worktree <abs path> --repo owner/name [--resume D<n>]
//
// --resume D<n> is for a cleanup that stopped at delete step D<n>. It runs C1,
// C2, C4 and C5 again. From D2 on it checks only C3's path part (that <wt> is
// a linked worktree of this repo, not the main checkout), because the worktree
// is detached from D2 on and the branch is gone from D4 on. It runs C6 and
// all of C3 only when resuming at D1, and prints the steps from D<n> on.
//
// Read-only apart from `git fetch`: it never deletes, pushes, switches or
// removes anything, and no command it prints has --force, -D or -f. The
// coordinator runs the printed commands itself, so every permission rule and
// hook still sees them. Exit 0 only when every check passes, 1 when one fails,
// 2 on a usage error. No dependencies. Installed by setup-agentic-workflow.

import fs from "node:fs";
import {
  allPass, assertSafeCommand, branchProblem, failed, failureFooter, firstLine, formatCheck, info, isPrNumber, isRepo,
  isSha, makeGit, parseArgs, pass, pathProblem, realGh, runningAsScript, skipped, viewPr,
} from "./merge-check.mjs";

// The delete steps, written exactly as the coordinator prompt writes them.
// D3's second line runs only when its first prints a sha.
export const DELETE_STEPS = [
  ["D1", "git -C '<wt>' push origin --delete '<branch>'"],
  ["D2", "git -C '<wt>' switch --detach <head>"],
  ["D3", "git -C '<wt>' rev-parse --verify --quiet '<branch>@{upstream}'"],
  ["D3 if that printed a sha:", "git -C '<wt>' branch --unset-upstream '<branch>'"],
  ["D4", "git -C '<wt>' branch -d '<branch>'"],
  ["D5", "git -C '<wt>' worktree remove '<wt>'"],
];
// The normal "nothing to do" result of a step, printed under it, which is
// not a failure.
export const STEP_NOTES = new Map([
  ["D1", "If it says the remote ref does not exist, the branch is already gone: that is not a failure, go on to D2."],
  ["D3", "Exit 1 with no output means the branch has no upstream: that is not a failure, go on to D4."],
]);
export const RESUME_STEPS = ["D1", "D2", "D3", "D4", "D5"];

// True caches, which C4 lets through when ignored: a path passes only when one
// of its folders is one of these. Build output (dist, build, target and the
// like) and virtualenvs fail, because a `.env` or other kept file can sit in them.
export const CACHE_FOLDERS = ["node_modules", "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache"];
// How many C4 paths it names before "and N more".
const MAX_LISTED = 10;

const fill = (template, { wt, branch, head }) =>
  template.replaceAll("<wt>", wt).replaceAll("<branch>", branch).replaceAll("<head>", head);

// C3: `<wt>` is a linked worktree of this repo, on `<branch>`, not the main
// checkout. With branch null, only the path part.
export function worktreeProblem(porcelain, wt, branch) {
  const same = (a, b) => {
    if (a === b) return true;
    try {
      return fs.realpathSync(a) === fs.realpathSync(b);
    } catch {
      return false;
    }
  };
  const entries = porcelain.split(/\n\n+/).map((block) => block.split("\n").filter(Boolean)).filter((e) => e.length);
  const pathOf = (entry) => entry.find((l) => l.startsWith("worktree "))?.slice("worktree ".length);
  if (entries.length === 0) return "git worktree list printed nothing";
  if (same(pathOf(entries[0]), wt)) return `${wt} is the main checkout`;
  const mine = entries.slice(1).find((entry) => same(pathOf(entry), wt));
  if (!mine) return `${wt} is not a linked worktree of this repo`;
  if (branch === null) return null;
  const on = mine.find((l) => l.startsWith("branch "))?.slice("branch ".length) ?? "a detached HEAD";
  return on === `refs/heads/${branch}` ? null : `${wt} is on ${on}, not refs/heads/${branch}`;
}

// C4: the `git status --porcelain -z --ignored=matching --untracked-files=all`
// entries that fail, as text.
export function statusProblems(statusZ) {
  const fields = statusZ.split("\0");
  const bad = [];
  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i];
    if (field === "") continue;
    const code = field.slice(0, 2);
    const file = field.slice(3);
    if (code[0] === "R" || code[0] === "C") i += 1; // a rename's old name follows
    const folders = file.split("/").slice(0, -1);
    if (code === "!!" && folders.some((folder) => CACHE_FOLDERS.includes(folder))) continue;
    bad.push(`${code === "!!" ? "ignored" : code === "??" ? "untracked" : "changed"} ${file}`);
  }
  return bad;
}

// Runs every check. Returns { checks, steps }: steps are [label, command]
// pairs to print when every check passed, else null.
export function cleanupCheck({ pr, branch: rowBranch, worktree: wt, repo, resume }, { gh = realGh, git = makeGit(wt) } = {}) {
  const checks = [];
  const view = viewPr(gh, pr, repo, "state,headRefName,headRefOid,baseRefName,isCrossRepository");
  const data = view.pr;
  if (view.error) checks.push(failed("C1", view.error));
  else if (data.state !== "MERGED") checks.push(failed("C1", `the PR shows ${data.state}, not merged`));
  else if (data.headRefName !== rowBranch) {
    checks.push(failed("C1", `the registry row names ${rowBranch}, but the PR's branch is ${data.headRefName}`));
  } else checks.push(pass("C1", `PR ${pr} is merged from ${data.headRefName}`));
  const c1 = checks[0].ok;

  const branch = data?.headRefName;
  const head = data?.headRefOid;
  if (!c1) checks.push(skipped("C2", "needs C1"));
  else {
    const problems = [
      branchProblem(branch, data.baseRefName) && `the branch ${branchProblem(branch, data.baseRefName)}`,
      !isSha(head) && "the head is not 40 hex characters",
      pathProblem(wt) && `the worktree path ${pathProblem(wt)}`,
    ].filter(Boolean);
    checks.push(problems.length ? failed("C2", `${problems.join("; ")}: not safe to put in a command`)
      : pass("C2", "the branch, head and worktree path are safe to put in a command"));
  }
  const ready = checks[1].ok === true;
  const needs = (name) => skipped(name, "needs C1 and C2");

  // From D2 on the worktree is detached and from D4 on the branch is gone, so
  // a resume there checks only the path part.
  const pathOnly = Boolean(resume) && resume !== "D1";
  if (!ready) checks.push(needs("C3"));
  else {
    const list = git(["worktree", "list", "--porcelain"]);
    const problem = list.code === 0 ? worktreeProblem(list.out, wt, pathOnly ? null : branch) : firstLine(list.err) || "git worktree list failed";
    if (problem) checks.push(failed("C3", problem));
    else checks.push(pass("C3", pathOnly ? `a linked worktree of this repo (its branch is not checked when resuming at ${resume})` : `a linked worktree on ${branch}`));
  }

  if (!ready) checks.push(needs("C4"));
  else {
    const status = git(["status", "--porcelain", "-z", "--ignored=matching", "--untracked-files=all"]);
    const bad = status.code === 0 ? statusProblems(status.out) : [firstLine(status.err) || "git status failed"];
    const listed = bad.length > MAX_LISTED ? [...bad.slice(0, MAX_LISTED), `and ${bad.length - MAX_LISTED} more`] : bad;
    checks.push(bad.length
      ? failed("C4", `the worktree holds ${listed.join(", ")}; \`worktree remove\` would delete them, ignored files such as \`.env\` too, and they would be lost`)
      : pass("C4", `nothing uncommitted, untracked or ignored apart from the caches ${CACHE_FOLDERS.join(", ")}`));
  }

  if (!ready) checks.push(needs("C5"));
  else {
    const fetches = [["fetch", "--prune", "origin"], ["fetch", "origin", `pull/${pr}/head`]].map((args) => git(args));
    const fetchFailed = fetches.find((run) => run.code !== 0);
    const count = fetchFailed ? null : git(["rev-list", "--count", `${head}..HEAD`]);
    if (fetchFailed) checks.push(failed("C5", `git fetch failed: ${firstLine(fetchFailed.err)}`));
    else if (count.code !== 0) checks.push(failed("C5", firstLine(count.err)));
    else if (count.out.trim() !== "0") checks.push(failed("C5", `${count.out.trim()} commit(s) in the worktree are not in the merged PR`));
    else checks.push(pass("C5", "every commit in the worktree is in the merged PR"));
  }

  let onOrigin = false;
  if (!ready) checks.push(needs("C6"));
  else if (data.isCrossRepository) checks.push(skipped("C6", "a PR from a fork: its branch is not on origin"));
  else if (resume && resume !== "D1") checks.push(skipped("C6", `resuming at ${resume}`));
  else {
    const remote = git(["ls-remote", "origin", `refs/heads/${branch}`]);
    const lines = remote.out.split("\n").filter(Boolean);
    if (remote.code !== 0) checks.push(failed("C6", firstLine(remote.err)));
    else if (lines.length === 0) checks.push(pass("C6", "the branch is already gone from origin"));
    else if (lines.length === 1 && lines[0].startsWith(`${head}\t`)) {
      onOrigin = true;
      checks.push(pass("C6", "the branch on origin is at the merged head"));
    } else checks.push(failed("C6", `someone pushed ${lines[0].split("\t")[0]} to ${branch} after the merge`));
  }

  if (!allPass(checks)) return { checks, steps: null, resume };
  const from = RESUME_STEPS.indexOf(resume ?? "D1");
  const steps = DELETE_STEPS
    .filter(([label]) => RESUME_STEPS.indexOf(label.slice(0, 2)) >= from)
    .filter(([label]) => label !== "D1" || onOrigin)
    // The values go in single quotes (or are a sha), so checking the template is enough.
    .map(([label, template]) => [label, fill(assertSafeCommand(template), { wt, branch, head })]);
  if (!onOrigin && from === 0) checks.push(info("D1", "not needed: the branch is not on origin"));
  return { checks, steps, resume };
}

const USAGE = "usage: cleanup-check.mjs --pr N --branch <registry row's branch> --worktree <abs path> --repo owner/name [--resume D<n>]";

export function usageProblem({ pr, branch, worktree, repo, resume }) {
  if (!isPrNumber(pr)) return "--pr must be a PR number";
  if (!isRepo(repo)) return "--repo must be owner/name";
  if (!branch) return "--branch must be the branch the registry row names";
  if (!worktree) return "--worktree must be the worktree the registry row names";
  if (resume !== undefined && !RESUME_STEPS.includes(resume)) return `--resume must be one of ${RESUME_STEPS.join(", ")}`;
  return null;
}

// Prints the result and returns the exit code.
export const CLEANUP_STOP = "Delete nothing. Stop and add the failing check as a `do` ask to the Open asks list in the coordinator chat.";

export function printCleanupCheck({ checks, steps, resume }, print = console.log) {
  for (const check of checks) print(formatCheck(check));
  if (steps) {
    print("\nEvery check passed. Run these yourself, one at a time, in order. Stop at the first that fails;"
      + " a result a note calls normal is not a failure:");
    for (const [label, command] of steps) {
      print(`${label} ${command}`);
      if (STEP_NOTES.has(label)) print(`   ${STEP_NOTES.get(label)}`);
    }
    return 0;
  }
  print(failureFooter(checks, { stop: CLEANUP_STOP }));
  if (resume) print(`Keep ${resume} in the registry row's notes, so the next run resumes there.`);
  return 1;
}

if (runningAsScript(import.meta.url)) {
  try {
    const args = parseArgs(process.argv.slice(2), ["pr", "branch", "worktree", "repo", "resume"]);
    const problem = usageProblem(args);
    if (problem) throw new Error(problem);
    process.exitCode = printCleanupCheck(cleanupCheck(args));
  } catch (error) {
    process.stderr.write(`cleanup-check: ${error.message}\n${USAGE}\n`);
    process.exitCode = 2;
  }
}
