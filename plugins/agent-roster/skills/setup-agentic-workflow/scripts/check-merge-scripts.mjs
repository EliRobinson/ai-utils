#!/usr/bin/env node
// Self-check for merge-check.mjs and cleanup-check.mjs: table-driven, one
// behaviour per case.
//
//   node scripts/check-merge-scripts.mjs
//
// Each case builds its own throwaway bare origin and clone in one temp folder:
// a worktree on a branch off origin/main, one commit pushed, and (for the
// cleanup cases) a squash merge into the origin's main. `gh` is a fake
// function; the real gh and the network are never used. The cleanup cases run
// the printed D commands, in order, against that temp clone only. At the end
// it removes only the temp folder it made. Exit 0 when every case passes.
// No dependencies. Installed by the setup-agentic-workflow skill.

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DELETE_STEPS, cleanupCheck, printCleanupCheck } from "./cleanup-check.mjs";
import { FORBIDDEN_FLAGS, makeGit, mergeCheck, printMergeCheck, realGh } from "./merge-check.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Strip GIT_* and ignore the user's git config, so nothing here can reach a
// real repo, a hook or a signing key. The scripts under test inherit this.
for (const key of Object.keys(process.env)) if (key.startsWith("GIT_")) delete process.env[key];
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0",
  GIT_AUTHOR_NAME: "check", GIT_AUTHOR_EMAIL: "check@example.invalid",
  GIT_COMMITTER_NAME: "check", GIT_COMMITTER_EMAIL: "check@example.invalid",
});

const BRANCH = "sam/1/feature";
const PR = "1";
const REPO = "o/r";
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "merge-scripts-")));

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
const write = (dir, file, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};

// A fresh fixture in its own folder under tmp: origin.git, a main clone and a
// worktree `wt` on BRANCH with one pushed commit (`head`), the PR's head ref.
let fixtures = 0;
function fixture() {
  const root = path.join(tmp, `case-${(fixtures += 1)}`);
  const origin = path.join(root, "origin.git");
  const main = path.join(root, "main");
  const wt = path.join(root, "wt");
  fs.mkdirSync(main, { recursive: true });
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(main, "init", "-q", "-b", "main");
  write(main, "docs/agents/git-workflow.md", "# Git workflow\n\n- **Merge style:** `squash`\n\n- **Merge policy:** `ask`\n");
  write(main, "AGENTS.md", "- **Merge policy: ask.** It is set in docs/agents/git-workflow.md.\n");
  write(main, ".github/workflows/ci.yml", "name: ci\n");
  write(main, ".gitignore", "node_modules/\n.env\n");
  git(main, "add", "-A");
  git(main, "commit", "-qm", "init");
  git(main, "remote", "add", "origin", origin);
  git(main, "push", "-q", "origin", "main");
  git(main, "fetch", "-q", "origin");
  // As an agent does it: the branch's upstream is origin/main.
  git(main, "worktree", "add", "-q", "-b", BRANCH, wt, "origin/main");
  const fx = { root, origin, main, wt };
  commitAndPush(fx, "feature.txt", "work\n");
  return fx;
}

// Commits a file in the worktree and pushes it as the agents do; the PR's head ref follows.
function commitAndPush(fx, file, text) {
  write(fx.wt, file, text);
  git(fx.wt, "add", file);
  git(fx.wt, "commit", "-qm", `add ${file}`);
  git(fx.wt, "push", "-q", "origin", `HEAD:refs/heads/${BRANCH}`);
  setPrHead(fx);
}
function setPrHead(fx) {
  fx.head = git(fx.wt, "rev-parse", "HEAD");
  git(fx.origin, "update-ref", `refs/pull/${PR}/head`, fx.head);
}

// A commit on origin's main, made in the main clone.
function advanceMain(fx, file = "other.txt") {
  write(fx.main, file, "main moved\n");
  git(fx.main, "add", file);
  git(fx.main, "commit", "-qm", `main adds ${file}`);
  git(fx.main, "push", "-q", "origin", "main");
}

// Squash-merges the PR into origin's main, as GitHub does.
function squashMerge(fx) {
  git(fx.main, "fetch", "-q", "origin");
  git(fx.main, "merge", "-q", "--squash", fx.head);
  git(fx.main, "commit", "-qm", "squash PR 1");
  git(fx.main, "push", "-q", "origin", "main");
  return fx;
}
const merged = () => squashMerge(fixture());

// Fake gh: records each call and answers `gh pr view` with the PR's fields.
const calls = [];
const fakeGh = (fields) => (args) => {
  calls.push(args.join(" "));
  return { code: 0, out: JSON.stringify(fields), err: "" };
};
const SUCCESS = [{ __typename: "CheckRun", name: "validate", status: "COMPLETED", conclusion: "SUCCESS" }];
const openPr = (fx, extra = {}) => fakeGh({ state: "OPEN", mergeable: "MERGEABLE", headRefOid: fx.head,
  headRefName: BRANCH, body: "## Review\n\nLevel: Normal\n", statusCheckRollup: SUCCESS, ...extra });
const mergedPr = (fx, extra = {}) => fakeGh({ state: "MERGED", headRefName: BRANCH, headRefOid: fx.head,
  baseRefName: "main", isCrossRepository: false, ...extra });

// Every printed line, from every run, for the flag case.
const printed = [];
const capture = (print, result) => {
  const lines = [];
  const code = print(result, (line) => lines.push(line));
  printed.push(...lines);
  return { code, out: lines.join("\n") };
};
const runMerge = (fx, { sha = fx.head, gh = openPr(fx) } = {}) =>
  capture(printMergeCheck, mergeCheck({ pr: PR, sha, worktree: fx.wt, repo: REPO }, { gh }));
const runCleanup = (fx, { gh = mergedPr(fx), wt = fx.wt, branch = BRANCH, resume } = {}) =>
  capture(printCleanupCheck, cleanupCheck({ pr: PR, branch, worktree: wt, repo: REPO, resume }, { gh }));

// The line for `name`, such as "FAIL C5" or "ok   C4", as its first word and name.
const lineOf = (out, name) => {
  const found = out.split("\n").find((l) => l.slice(5).startsWith(`${name}:`) || l.slice(5) === name);
  return found ? `${found.slice(0, 4).trim()} ${name}` : `no ${name} line`;
};
const merge = (setup, name, options) => () => {
  const fx = fixture();
  const opts = setup?.(fx) ?? {};
  return lineOf(runMerge(fx, { ...options?.(fx), ...opts }).out, name);
};
const cleanup = (setup, name) => () => {
  const fx = merged();
  const opts = setup?.(fx) ?? {};
  return lineOf(runCleanup(fx, opts).out, name);
};

// Runs the printed D steps as the coordinator does: each line in a shell,
// D3's second line only when its first printed a sha. `skip` leaves out the
// steps whose label starts with it. Returns false at the first failing step.
function runSteps(out, skip = null) {
  let lastOut = "";
  for (const line of out.split("\n").filter((l) => /^D[1-5] /.test(l))) {
    const conditional = line.startsWith("D3 if that printed a sha: ");
    const command = conditional ? line.slice("D3 if that printed a sha: ".length) : line.slice(3);
    if (skip && line.startsWith(skip)) continue;
    if (conditional && lastOut.trim() === "") continue;
    const run = spawnSync("/bin/sh", ["-c", command], { encoding: "utf8" });
    lastOut = run.stdout;
    if (run.status !== 0 && !line.startsWith("D3 git")) return false;
  }
  return true;
}
const branchesIn = (fx) => git(fx.main, "branch", "--list", BRANCH);
const worktreeCount = (fx) => git(fx.main, "worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("worktree ")).length;
const cleanedUp = (skip) => {
  const fx = merged();
  const ran = runSteps(runCleanup(fx).out, skip);
  return { fx, ran };
};

// Everything a check could change: local branches, worktrees, the worktree's
// HEAD, status and files, and origin's refs. Remote-tracking refs are left
// out: `git fetch` is the one write the scripts make.
function snapshot(fx) {
  const files = (dir) => fs.readdirSync(dir, { recursive: true })
    .filter((f) => f !== ".git" && !f.startsWith(`.git${path.sep}`)).sort()
    .map((f) => {
      const stat = fs.statSync(path.join(dir, f));
      return `${f} ${stat.size} ${stat.mtimeMs}`;
    });
  return JSON.stringify([
    git(fx.main, "for-each-ref", "refs/heads", "--format=%(refname) %(objectname) %(upstream)"),
    git(fx.main, "worktree", "list", "--porcelain"),
    git(fx.wt, "status", "--porcelain", "--ignored"),
    git(fx.wt, "rev-parse", "--symbolic-full-name", "HEAD"),
    git(fx.origin, "for-each-ref", "--format=%(refname) %(objectname)"),
    files(fx.wt), files(fx.main),
  ]);
}
const unchangedAfter = (build, run) => () => {
  const fx = build();
  const before = snapshot(fx);
  run(fx);
  return snapshot(fx) === before;
};

const prompt = path.join(HERE, "..", "..", "..", "coordinator", "coordinator-prompt.md");
const hasFlag = (line) => FORBIDDEN_FLAGS.some((flag) => line.split(/\s+/).includes(flag));
const refuses = (fn) => {
  try {
    fn();
    return "ran";
  } catch (error) {
    return error.message.startsWith("refused") ? "refused" : error.message;
  }
};

// [behaviour, got (a function, run on its own), expected]
const CASES = [
  // merge-check.mjs
  ["a ready PR passes the merge check", () => runMerge(fixture()).code, 0],
  ["a ready PR prints the merge command with the approved sha",
    () => { const fx = fixture(); return runMerge(fx).out.split("\n").at(-1) === `gh pr merge ${PR} --squash --match-head-commit ${fx.head} -R ${REPO}`; }, true],
  ["a PR head that is not the approved sha fails the merge check",
    merge(null, "PR head", (fx) => ({ sha: git(fx.wt, "rev-parse", "HEAD^") })), "FAIL PR head"],
  ["a worktree not at the approved sha fails the merge check",
    merge((fx) => {
      write(fx.wt, "later.txt", "x\n");
      git(fx.wt, "add", "later.txt");
      git(fx.wt, "commit", "-qm", "not pushed");
    }, "local head"),
    "FAIL local head"],
  ["one commit behind origin/main fails the merge check", merge((fx) => advanceMain(fx), "behind origin/main"),
    "FAIL behind origin/main"],
  ["a clean catch-up merge passes the merge-commit check", merge((fx) => {
    advanceMain(fx);
    git(fx.wt, "fetch", "-q", "origin");
    git(fx.wt, "merge", "-q", "--no-edit", "origin/main");
    git(fx.wt, "push", "-q", "origin", `HEAD:refs/heads/${BRANCH}`);
    setPrHead(fx);
    return { sha: fx.head, gh: openPr(fx) };
  }, "merge commits"), "ok merge commits"],
  ["a closed PR fails the merge check", merge((fx) => ({ gh: openPr(fx, { state: "CLOSED" }) }), "PR open"), "FAIL PR open"],
  ["a PR GitHub cannot merge fails the merge check",
    merge((fx) => ({ gh: openPr(fx, { mergeable: "CONFLICTING" }) }), "PR mergeable"), "FAIL PR mergeable"],
  ["a PR body with no review record fails the merge check",
    merge((fx) => ({ gh: openPr(fx, { body: "no record" }) }), "review record"), "FAIL review record"],
  ["a failed CI check fails the merge check", merge((fx) => ({
    gh: openPr(fx, { statusCheckRollup: [{ ...SUCCESS[0], conclusion: "FAILURE" }] }) }), "CI checks"), "FAIL CI checks"],
  ["no CI checks reported fails the merge check",
    merge((fx) => ({ gh: openPr(fx, { statusCheckRollup: [] }) }), "CI checks"), "FAIL CI checks"],
  ["a running CI check fails the merge check", merge((fx) => ({
    gh: openPr(fx, { statusCheckRollup: [{ ...SUCCESS[0], status: "IN_PROGRESS", conclusion: "" }] }) }), "CI checks"),
  "FAIL CI checks"],
  ["the merge style comes from origin/main, not the worktree", () => {
    const fx = fixture();
    write(fx.wt, "docs/agents/git-workflow.md", "- **Merge style:** `rebase`\n");
    return runMerge(fx).out.includes("--squash --match-head-commit");
  }, true],
  ["a failed merge check prints no merge command",
    () => runMerge(fixture(), { sha: "0".repeat(40) }).out.includes("gh pr merge"), false],
  ["a failed merge check exits 1", () => runMerge(fixture(), { sha: "0".repeat(40) }).code, 1],
  ["the merge check changes no branch, worktree or file",
    unchangedAfter(fixture, (fx) => runMerge(fx)), true],

  // cleanup-check.mjs
  ["a clean merged branch passes the cleanup check", () => runCleanup(merged()).code, 0],
  ["the printed D commands all succeed, in order", () => cleanedUp().ran, true],
  ["the printed D commands leave no local branch", () => branchesIn(cleanedUp().fx), ""],
  ["the printed D commands leave one worktree, the main checkout", () => worktreeCount(cleanedUp().fx), 1],
  ["the printed D commands delete the branch on origin",
    () => { const { fx } = cleanedUp(); return git(fx.main, "ls-remote", "origin", `refs/heads/${BRANCH}`); }, ""],
  ["without D3 the branch is not deleted (branch -d refuses)", () => branchesIn(cleanedUp("D3").fx) !== "", true],
  ["an extra local commit fails C5", cleanup((fx) => {
    write(fx.wt, "late.txt", "x\n");
    git(fx.wt, "add", "late.txt");
    git(fx.wt, "commit", "-qm", "late");
  }, "C5"), "FAIL C5"],
  ["an untracked file fails C4", cleanup((fx) => write(fx.wt, "notes.txt", "x\n"), "C4"), "FAIL C4"],
  ["an ignored .env file fails C4", cleanup((fx) => write(fx.wt, ".env", "X=1\n"), "C4"), "FAIL C4"],
  ["an uncommitted change fails C4", cleanup((fx) => write(fx.wt, "feature.txt", "changed\n"), "C4"), "FAIL C4"],
  ["an ignored node_modules folder passes C4", cleanup((fx) => write(fx.wt, "node_modules/x/index.js", "x\n"), "C4"),
    "ok C4"],
  ["a remote branch at another sha fails C6", cleanup((fx) => {
    const other = git(fx.main, "commit-tree", `${fx.head}^{tree}`, "-p", fx.head, "-m", "pushed after the merge");
    git(fx.main, "push", "-q", "origin", `${other}:refs/heads/${BRANCH}`);
  }, "C6"), "FAIL C6"],
  ["a branch already gone from origin passes C6",
    cleanup((fx) => git(fx.main, "push", "-q", "origin", "--delete", BRANCH), "C6"), "ok C6"],
  ["a branch already gone from origin prints no D1 command", () => {
    const fx = merged();
    git(fx.main, "push", "-q", "origin", "--delete", BRANCH);
    return runCleanup(fx).out.split("\n").some((l) => l.startsWith("D1 git"));
  }, false],
  ["a PR that is not merged fails C1", cleanup((fx) => ({ gh: mergedPr(fx, { state: "OPEN" }) }), "C1"), "FAIL C1"],
  ["a registry row naming another branch fails C1", cleanup(() => ({ branch: "sam/2/other" }), "C1"), "FAIL C1"],
  ["a worktree path with a ' fails C2", cleanup((fx) => ({ wt: `${fx.wt}'x` }), "C2"), "FAIL C2"],
  ["a head that is not 40 hex characters fails C2",
    cleanup((fx) => ({ gh: mergedPr(fx, { headRefOid: "abc" }) }), "C2"), "FAIL C2"],
  ["a branch named main fails C2", cleanup((fx) => ({ branch: "main", gh: mergedPr(fx, { headRefName: "main" }) }), "C2"),
    "FAIL C2"],
  ["the main checkout fails C3", cleanup((fx) => ({ wt: fx.main }), "C3"), "FAIL C3"],
  ["a PR from a fork skips C6", cleanup((fx) => ({ gh: mergedPr(fx, { isCrossRepository: true }) }), "C6"), "skip C6"],
  ["a resume at D4 skips C3", cleanup((fx) => {
    git(fx.wt, "switch", "-q", "--detach", fx.head);
    git(fx.wt, "branch", "-q", "--unset-upstream", BRANCH);
    git(fx.wt, "branch", "-q", "-d", BRANCH);
    return { resume: "D4" };
  }, "C3"), "skip C3"],
  ["a resume at D4 prints only D4 and D5", () => {
    const fx = merged();
    git(fx.wt, "switch", "-q", "--detach", fx.head);
    return runCleanup(fx, { resume: "D4" }).out.split("\n").filter((l) => /^D\d/.test(l)).map((l) => l.slice(0, 2)).join(",");
  }, "D4,D5"],
  ["a failed cleanup check prints no D command",
    () => /^D\d/m.test(runCleanup(merged(), { branch: "sam/2/other" }).out), false],
  ["a failed cleanup check exits 1", () => runCleanup(merged(), { branch: "sam/2/other" }).code, 1],
  ["the cleanup check changes no branch, worktree or file",
    unchangedAfter(merged, (fx) => runCleanup(fx)), true],
  ["a failing cleanup check changes no branch, worktree or file",
    unchangedAfter(() => { const fx = merged(); write(fx.wt, ".env", "X=1\n"); return fx; }, (fx) => runCleanup(fx)), true],

  // Both scripts.
  ["no printed line has --force, -D, -f or --admin", () => printed.filter(hasFlag).join(" | "), ""],
  ["the scripts call gh only for gh pr view", () => calls.filter((c) => !c.startsWith("pr view ")).join(" | "), ""],
  ["the git runner refuses a write before it runs", () => refuses(() => makeGit(tmp)(["push", "origin"])), "refused"],
  ["the git runner refuses worktree remove", () => refuses(() => makeGit(tmp)(["worktree", "remove", "x"])), "refused"],
  ["the gh runner refuses gh pr merge", () => refuses(() => realGh(["pr", "merge", "1"])), "refused"],
  ["merge-check.mjs with no arguments exits 2",
    () => spawnSync(process.execPath, [path.join(HERE, "merge-check.mjs")]).status, 2],
  ["cleanup-check.mjs with a bad --resume exits 2", () => spawnSync(process.execPath, [path.join(HERE, "cleanup-check.mjs"),
    "--pr", "1", "--branch", BRANCH, "--worktree", tmp, "--repo", REPO, "--resume", "D9"]).status, 2],
];

// The coordinator prompt gives each D command word for word, when it sits next to this copy (in the plugin).
if (fs.existsSync(prompt)) {
  const text = fs.readFileSync(prompt, "utf8");
  for (const [label, template] of DELETE_STEPS) {
    CASES.push([`the coordinator prompt gives ${label.slice(0, 2)}'s command ${template}`, () => text.includes(template), true]);
  }
} else {
  console.log("skip the coordinator prompt cases: coordinator/coordinator-prompt.md is not next to this copy");
}

let failures = 0;
try {
  for (const [behaviour, got, expected] of CASES) {
    let value;
    try {
      value = got();
    } catch (error) {
      value = `error: ${error.message.split("\n")[0]}`;
    }
    const ok = value === expected;
    if (!ok) failures += 1;
    console.log(`${ok ? "ok  " : "FAIL"} ${behaviour}${ok ? "" : `: got ${JSON.stringify(value)}, expected ${JSON.stringify(expected)}`}`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(failures === 0 ? `\nAll ${CASES.length} cases pass.` : `\n${failures} of ${CASES.length} cases failed.`);
process.exitCode = failures === 0 ? 0 : 1;
