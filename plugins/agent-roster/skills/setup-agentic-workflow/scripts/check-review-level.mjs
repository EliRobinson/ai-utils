#!/usr/bin/env node
// Self-check for review-level.mjs: table-driven, one behaviour per case.
//
//   node scripts/check-review-level.mjs
//
// Exit 0 when every case passes. Pure: reads no repo. Installed by the
// setup-agentic-workflow skill.

import { levelOf, versionOnly } from "./review-level.mjs";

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
    ["plugin manifest that is not a bump", "plugins/p/.claude-plugin/plugin.json"],
    ["CI", ".gitlab-ci.yml"],
    ["container", "Dockerfile"],
  ].map(([what, p]) => [`${what} (${p}) is Risky`, diff(stat(p)), level, "Risky"]),
  ["a sensitive path wins over a small docs diff", diff(stat("README.md"), stat("SECURITY.md"), stat(".github/x.md")), level, "Risky"],
  // When unsure, the higher level.
  ["an empty diff is Normal", "", level, "Normal"],
  ["a binary docs file is Normal", diff("-\t-\tdocs/diagram.pdf"), level, "Normal"],
  ["a line it cannot read is Risky", diff("garbage"), level, "Risky"],
  ["NUL-separated numstat is read", `1\t0\tdocs/a.md\0`, level, "Small"],
  // Reviewers per level: the spec critic is the main one.
  ["Small needs the spec critic on Sonnet", diff(stat("README.md")), needs("Spec critic"), "Sonnet"],
  ["Small needs no Thermonuclear", diff(stat("README.md")), needs("Thermonuclear"), "not needed"],
  ["Small needs no copy critic", diff(stat("README.md")), needs("Copy critic"), "not needed"],
  ["Normal needs the spec critic on Opus", diff(stat("src/a.py")), needs("Spec critic"), "Opus"],
  ["Normal needs no Thermonuclear", diff(stat("src/a.py")), needs("Thermonuclear"), "not needed"],
  ["Normal with code needs the correctness critic on Opus", diff(stat("src/a.py")), needs("Correctness critic"), "Opus"],
  ["Normal with tests needs the correctness critic on Opus", diff(stat("tests/a.py", 60)), needs("Correctness critic"), "Opus"],
  ["Normal with only docs needs no correctness critic", diff(stat("docs/agents/a.md")), needs("Correctness critic"), "not needed"],
  ["Normal with text needs the copy critic", diff(stat("src/a.py")), needs("Copy critic"), "Sonnet"],
  ["Normal with only tests needs no copy critic", diff(stat("tests/a.py", 60)), needs("Copy critic"), "not needed"],
  ["Normal without UI needs no design critic", diff(stat("src/a.py")), needs("Design critic"), "not needed"],
  ["UI needs the design critic", diff(stat("src/App.tsx")), needs("Design critic"), "Sonnet"],
  ["UI needs the accessibility critic", diff(stat("web/site.css")), needs("Accessibility critic"), "Sonnet"],
  ["Normal needs no security critic", diff(stat("src/a.py")), needs("Security critic"), "not needed"],
  ["Risky needs the security critic on Opus", diff(stat("Dockerfile")), needs("Security critic"), "Opus"],
  ["Risky needs the correctness critic on Opus", diff(stat("Dockerfile")), needs("Correctness critic"), "Opus"],
  ["Risky needs the spec critic on Opus", diff(stat("Dockerfile")), needs("Spec critic"), "Opus"],
  ["Risky needs Thermonuclear on Opus", diff(stat("Dockerfile")), needs("Thermonuclear"), "Opus"],
  ["Risky with only docs still needs the correctness critic", diff(stat(".github/a.md")), needs("Correctness critic"), "Opus"],
  ["Risky never needs the DRY critic", diff(stat("Dockerfile")), needs("DRY critic"), "not needed"],
  // The fix check.
  ["Small's fix check runs on Sonnet", diff(stat("README.md")), (r) => r.fixCheck, "Sonnet"],
  ["Normal's fix check runs on Sonnet", diff(stat("src/a.py")), (r) => r.fixCheck, "Sonnet"],
  ["Risky's fix check runs on Opus", diff(stat("Dockerfile")), (r) => r.fixCheck, "Opus"],
];

// Version bumps in plugin manifests: [behaviour, path, before, after, version-only].
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const PLUGIN = { name: "p", version: "1.0.0", optionalDependencies: [{ name: "d", version: "=1.0.0" }] };
const MARKET = { name: "m", metadata: { version: "2.0.0" }, plugins: [{ name: "p", source: "./p", version: "1.0.0" }] };
const BUMPS = [
  ["plugin.json version only", "p/.claude-plugin/plugin.json", json(PLUGIN), json({ ...PLUGIN, version: "1.1.0" }), true],
  ["marketplace entry version only", ".claude-plugin/marketplace.json", json(MARKET),
    json({ ...MARKET, plugins: [{ ...MARKET.plugins[0], version: "1.1.0" }] }), true],
  ["marketplace metadata version only", ".claude-plugin/marketplace.json", json(MARKET),
    json({ ...MARKET, metadata: { version: "2.1.0" } }), true],
  ["version and description", "p/.claude-plugin/plugin.json", json(PLUGIN),
    json({ ...PLUGIN, version: "1.1.0", description: "new" }), false],
  ["a dependency's version", "p/.claude-plugin/plugin.json", json(PLUGIN),
    json({ ...PLUGIN, optionalDependencies: [{ name: "d", version: "=2.0.0" }] }), false],
  ["a marketplace source change", ".claude-plugin/marketplace.json", json(MARKET),
    json({ ...MARKET, plugins: [{ ...MARKET.plugins[0], source: "./q" }] }), false],
  ["an added file", "p/.claude-plugin/plugin.json", null, json(PLUGIN), false],
  ["a deleted file", "p/.claude-plugin/plugin.json", json(PLUGIN), null, false],
  ["text that is not JSON", "p/.claude-plugin/plugin.json", json(PLUGIN), "{ version: 2", false],
  ["another manifest file", "p/.claude-plugin/hooks.json", "{}", "{}", false],
];
// levelOf with a path the bump check passed, or did not.
const LEVEL_WITH_BUMP = [
  ["a version-only manifest is Normal", diff(stat("p/.claude-plugin/plugin.json", 1, 1)), ["p/.claude-plugin/plugin.json"], "Normal"],
  ["a manifest that is not a bump stays Risky", diff(stat("p/.claude-plugin/plugin.json", 1, 1)), [], "Risky"],
  ["a bump next to another sensitive path stays Risky", diff(stat("p/.claude-plugin/plugin.json", 1, 1), stat("Dockerfile")),
    ["p/.claude-plugin/plugin.json"], "Risky"],
  ["a bump does not clear a path in another sensitive class", diff(stat("p/.claude-plugin/settings.json", 1, 1)),
    ["p/.claude-plugin/settings.json"], "Risky"],
];

let failed = 0;
const report = (behaviour, got, expected) => {
  const ok = got === expected;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${behaviour}${ok ? "" : `: got ${got}, expected ${expected}`}`);
};
for (const [behaviour, file, before, after, expected] of BUMPS) report(behaviour, versionOnly(file, before, after), expected);
for (const [behaviour, numstat, bumps, expected] of LEVEL_WITH_BUMP) report(behaviour, levelOf(numstat, new Set(bumps)).level, expected);
for (const [behaviour, numstat, read, expected] of CASES) {
  const got = read(levelOf(numstat));
  report(behaviour, got, expected);
}
const total = BUMPS.length + LEVEL_WITH_BUMP.length + CASES.length;
console.log(failed === 0 ? `\nAll ${total} cases pass.` : `\n${failed} of ${total} cases failed.`);
process.exitCode = failed === 0 ? 0 : 1;
