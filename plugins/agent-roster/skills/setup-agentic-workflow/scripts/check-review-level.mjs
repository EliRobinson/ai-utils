#!/usr/bin/env node
// Self-check for review-level.mjs: table-driven, one behaviour per case.
//
//   node scripts/check-review-level.mjs
//
// Exit 0 when every case passes. Pure: reads no repo. Installed by the
// setup-agentic-workflow skill.

import { levelOf } from "./review-level.mjs";

// A numstat line: lines added, lines deleted, path.
const stat = (path, added = 1, deleted = 0) => `${added}\t${deleted}\t${path}`;
const diff = (...lines) => lines.join("\n");

// [behaviour, numstat, what to read from the result, expected]
const level = (r) => r.level;
const needs = (who) => (r) => r.required[who] ?? "not needed";
const CASES = [
  // Each level.
  ["a small docs change is Small", diff(stat("README.md", 10, 2)), level, "Small"],
  ["a small test change is Small", diff(stat("src/tests/test_parse.py", 20, 5)), level, "Small"],
  ["a code change is Normal", diff(stat("src/parse.py", 3, 1)), level, "Normal"],
  ["a sensitive path is Risky", diff(stat(".github/workflows/ci.yml")), level, "Risky"],
  // Lines.
  ["49 changed lines of docs stay Small", diff(stat("docs/a.md", 40, 9)), level, "Small"],
  ["50 changed lines of docs are Normal", diff(stat("docs/a.md", 40, 10)), level, "Normal"],
  ["lines count across files", diff(stat("docs/a.md", 25), stat("docs/b.md", 25)), level, "Normal"],
  // Test paths.
  ...["tests/x.py", "pkg/__tests__/x.js", "spec/x.rb", "src/x.test.ts", "src/x.spec.tsx", "x_test.go", "test_x.py"]
    .map((p) => [`${p} counts as a test`, diff(stat(p)), level, "Small"]),
  // Agent rules make a PR at least Normal.
  ...["plugins/p/agents/a.md", "plugins/p/skills/s/SKILL.md", "plugins/p/coordinator/c.md", "docs/agents/x.md",
    "AGENTS.md", "CLAUDE.md", "sub/AGENTS.md"]
    .map((p) => [`agent rule ${p} is at least Normal`, diff(stat(p)), level, "Normal"]),
  // Sensitive paths make a PR Risky, each class once.
  ...[
    ["hook script", "scripts/guard-main-checkout-hook.mjs"],
    ["git hook folder", ".husky/pre-commit"],
    ["review gate doc", "docs/agents/review-gate.md"],
    ["review gate hook", "scripts/review-gate-hook.mjs"],
    ["level script", "scripts/review-level.mjs"],
    [".claude/", ".claude/agents/x.md"],
    [".github/", ".github/CODEOWNERS"],
    ["settings", "config/settings.py"],
    ["auth", "src/auth/login.ts"],
    ["secrets", ".env.example"],
    ["secret store", "deploy/secrets.yaml"],
    ["dependencies", "package-lock.json"],
    ["python requirements", "requirements-dev.txt"],
    ["plugin manifest", ".claude-plugin/marketplace.json"],
    ["CI", ".gitlab-ci.yml"],
    ["container", "Dockerfile"],
  ].map(([what, p]) => [`${what} (${p}) is Risky`, diff(stat(p)), level, "Risky"]),
  ["a sensitive path wins over a small docs diff", diff(stat("README.md"), stat("SECURITY.md"), stat(".github/x.md")), level, "Risky"],
  // When unsure, the higher level.
  ["an empty diff is Normal", "", level, "Normal"],
  ["a binary docs file is Normal", diff("-\t-\tdocs/diagram.pdf"), level, "Normal"],
  ["a line it cannot read is Risky", diff("garbage"), level, "Risky"],
  ["NUL-separated numstat is read", `1\t0\tdocs/a.md\0`, level, "Small"],
  // Reviewers per level.
  ["Small needs Thermonuclear on Sonnet", diff(stat("README.md")), needs("Thermonuclear"), "Sonnet"],
  ["Small needs no copy critic", diff(stat("README.md")), needs("Copy critic"), "not needed"],
  ["Normal needs Thermonuclear on Opus", diff(stat("src/a.py")), needs("Thermonuclear"), "Opus"],
  ["Normal with text needs the copy critic", diff(stat("src/a.py")), needs("Copy critic"), "Sonnet"],
  ["Normal with only tests needs no copy critic", diff(stat("tests/a.py", 60)), needs("Copy critic"), "not needed"],
  ["Normal without UI needs no design critic", diff(stat("src/a.py")), needs("Design critic"), "not needed"],
  ["UI needs the design critic", diff(stat("src/App.tsx")), needs("Design critic"), "Sonnet"],
  ["UI needs the accessibility critic", diff(stat("web/site.css")), needs("Accessibility critic"), "Sonnet"],
  ["Normal needs no security critic", diff(stat("src/a.py")), needs("Security critic"), "not needed"],
  ["Risky needs the security critic on Opus", diff(stat("Dockerfile")), needs("Security critic"), "Opus"],
  ["Risky needs the correctness critic on Opus", diff(stat("Dockerfile")), needs("Correctness critic"), "Opus"],
  ["Risky never needs the spec critic", diff(stat("Dockerfile")), needs("Spec critic"), "not needed"],
  // The fix check.
  ["Small's fix check runs on Sonnet", diff(stat("README.md")), (r) => r.fixCheck, "Sonnet"],
  ["Normal's fix check runs on Sonnet", diff(stat("src/a.py")), (r) => r.fixCheck, "Sonnet"],
  ["Risky's fix check runs on Opus", diff(stat("Dockerfile")), (r) => r.fixCheck, "Opus"],
];

let failed = 0;
for (const [behaviour, numstat, read, expected] of CASES) {
  const got = read(levelOf(numstat));
  const ok = got === expected;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${behaviour}${ok ? "" : `: got ${got}, expected ${expected}`}`);
}
console.log(failed === 0 ? `\nAll ${CASES.length} cases pass.` : `\n${failed} of ${CASES.length} cases failed.`);
process.exitCode = failed === 0 ? 0 : 1;
