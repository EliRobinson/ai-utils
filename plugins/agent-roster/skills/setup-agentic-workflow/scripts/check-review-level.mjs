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
const fixCheck = (r) => `${r.fixCheck.agent} on ${r.fixCheck.model}`;
const CASES = [
  // Each level.
  ["a small docs change is Small", diff(stat("docs/guide.md", 10, 2)), level, "Small"],
  ["a small test change is Small", diff(stat("src/tests/test_parse.py", 20, 5)), level, "Small"],
  ["a code change is Normal", diff(stat("src/parse.py", 3, 1)), level, "Normal"],
  ["a sensitive path is Risky", diff(stat(".github/workflows/ci.yml")), level, "Risky"],
  // Lines.
  ["49 changed lines of docs stay Small", diff(stat("docs/a.md", 40, 9)), level, "Small"],
  ["50 changed lines of docs are Normal", diff(stat("docs/a.md", 40, 10)), level, "Normal"],
  ["lines count across files", diff(stat("docs/a.md", 25), stat("docs/b.md", 25)), level, "Normal"],
  // Test files are named as tests; other files in a test folder are code.
  ...["src/x.test.ts", "src/x.spec.tsx", "x_test.go", "test_x.py", "spec/x_spec.rb"]
    .map((p) => [`${p} counts as a test`, diff(stat(p)), level, "Small"]),
  ...["tests/conftest.py", "tests/setup.sh", "pkg/__tests__/helpers.js"]
    .map((p) => [`${p} is not a test`, diff(stat(p)), level, "Normal"]),
  // Agent rules, READMEs and SECURITY files make a PR at least Normal.
  ...["plugins/p/agents/a.md", "plugins/p/skills/s/SKILL.md", "plugins/p/coordinator/c.md", "plugins/p/commands/c.md",
    "plugins/p/output-styles/o.md", "docs/agents/x.md", "AGENTS.md", "CLAUDE.md", "sub/AGENTS.md", "README.md",
    "plugins/p/README.md", "SECURITY.md"]
    .map((p) => [`${p} is at least Normal`, diff(stat(p)), level, "Normal"]),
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
    ["MCP config", ".mcp.json"],
    ["plugin MCP config", "plugins/p/.mcp.json"],
    ["dev container", ".devcontainer/devcontainer.json"],
    ["editor tasks", ".vscode/tasks.json"],
    ["git attributes", ".gitattributes"],
  ].map(([what, p]) => [`${what} (${p}) is Risky`, diff(stat(p)), level, "Risky"]),
  ["a deleted sensitive file is Risky", diff(stat("Dockerfile", 0, 12)), level, "Risky"],
  ["a sensitive path wins over a small docs diff", diff(stat("docs/a.md"), stat(".github/x.md")), level, "Risky"],
  // When unsure, the higher level.
  ["an empty diff is Normal", "", level, "Normal"],
  ["a binary docs file is Normal", diff("-\t-\tdocs/diagram.pdf"), level, "Normal"],
  ["a line it cannot read is Risky", diff("garbage"), level, "Risky"],
  ["NUL-separated numstat is read", `1\t0\tdocs/a.md\0`, level, "Small"],
  ["a path with a newline in it is Risky", `1\t0\tdocs/a\nb.md\0`, level, "Risky"],
  // Reviewers per level: the spec critic is the main one.
  ...[
    ["Small", "docs/a.md", { "Spec critic": "Sonnet" }],
    ["Normal with code", "src/a.py", { "Spec critic": "Opus", "Correctness critic": "Opus", "Copy critic": "Sonnet" }],
    ["Normal with an agent rule", "docs/agents/a.md", { "Spec critic": "Opus", "Copy critic": "Sonnet", "Design critic": "Sonnet" }],
    ["Normal with UI", "web/site.css", { "Spec critic": "Opus", "Correctness critic": "Opus", "Copy critic": "Sonnet",
      "Design critic": "Sonnet", "Accessibility critic": "Sonnet" }],
    ["Risky", "Dockerfile", { "Spec critic": "Opus", "Correctness critic": "Opus", "Copy critic": "Sonnet",
      Thermonuclear: "Opus", "Security critic": "Opus" }],
    ["Risky with only docs", ".github/a.md", { "Spec critic": "Opus", "Copy critic": "Sonnet", Thermonuclear: "Opus",
      "Security critic": "Opus", "Correctness critic": "Opus" }],
  ].map(([what, p, want]) =>
    [`${what} needs exactly ${Object.keys(want).join(", ")}`, diff(stat(p)),
      (r) => JSON.stringify(Object.entries(r.required).sort()), JSON.stringify(Object.entries(want).sort())]),
  ["Normal with only tests needs the spec and correctness critics", diff(stat("tests/test_a.py", 60)),
    (r) => Object.keys(r.required).sort().join(", "), "Correctness critic, Spec critic"],
  // Screenshots: a UI file that is not a test and not under docs/.
  ...[
    ["a stylesheet", "web/site.css", true],
    ["a component", "src/Button.tsx", true],
    ["a UI test", "src/Button.test.tsx", false],
    ["a docs image", "docs/shot.png", false],
    ["a Python file", "src/a.py", false],
    ["a markdown file", "README.md", false],
  ].map(([what, p, want]) => [`${what} (${p}) ${want ? "needs" : "needs no"} screenshots`, diff(stat(p)), (r) => String(r.screenshotPaths.length > 0), String(want)]),
  ["screenshotPaths names every UI file", diff(stat("a.css"), stat("b.css"), stat("c.css"), stat("d.css")),
    (r) => r.screenshotPaths.join(","), "a.css,b.css,c.css,d.css"],
  // The fix check agent and model.
  ["Small's fix check is the spec critic on Sonnet", diff(stat("docs/a.md")), fixCheck, "spec-critic on Sonnet"],
  ["a docs-only Normal fix check is the spec critic on Sonnet", diff(stat("docs/agents/a.md")), fixCheck, "spec-critic on Sonnet"],
  ["a code Normal fix check is the correctness critic on Sonnet", diff(stat("src/a.py")), fixCheck, "correctness-critic on Sonnet"],
  ["Risky's fix check is the correctness critic on Opus", diff(stat("Dockerfile")), fixCheck, "correctness-critic on Opus"],
  ["Risky docs-only fix check is spec-critic on Opus", diff(stat(".github/a.md")), fixCheck, "spec-critic on Opus"],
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
  ["marketplace top-level version only", ".claude-plugin/marketplace.json", json(MARKET),
    json({ ...MARKET, version: "3.0.0" }), true],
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
