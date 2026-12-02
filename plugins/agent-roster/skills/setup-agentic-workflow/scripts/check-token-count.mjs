#!/usr/bin/env node
// Self-check for token-count.mjs: table-driven, one behaviour per case.
//
//   node scripts/check-token-count.mjs
//
// Exit 0 when every case passes. It builds small made-up session logs in a
// temporary folder, never reads real ones, and removes the folder at the end.
// Installed by the setup-agentic-workflow skill.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { countTokens, readLogs, run } from "./token-count.mjs";

const SCRIPT = fileURLToPath(new URL("./token-count.mjs", import.meta.url));
// Message text in the fixtures. It must never reach the output or the saved file.
const SECRET = "SECRET-MESSAGE-TEXT-do-not-copy";
const TICKET = "73";
const BRANCH = `sam/${TICKET}/status-and-cost`;
const OTHER = "sam/80/other-work";

// One assistant line, the shape Claude Code writes, with message text in it.
const usage = (input, output, write = 0, read = 0) => ({
  input_tokens: input, output_tokens: output, cache_creation_input_tokens: write, cache_read_input_tokens: read,
});
const assistant = ({ agentId, branch = BRANCH, model = "claude-sonnet-x", id, use = usage(10, 5), extra = {} }) => ({
  type: "assistant", sessionId: "s1", uuid: `u-${id}-${Math.random()}`, gitBranch: branch, cwd: "/w",
  ...(agentId ? { agentId, isSidechain: true } : {}),
  message: { id, role: "assistant", model, usage: use, content: [{ type: "text", text: SECRET }] },
  ...extra,
});
const user = ({ agentId, branch = BRANCH }) => ({
  type: "user", sessionId: "s1", gitBranch: branch, ...(agentId ? { agentId } : {}),
  message: { role: "user", content: `${SECRET} in a prompt` },
});
const jsonl = (...lines) => lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n";

// A temporary root with logs/, status/ and outside/ folders, filled from `files`
// ({ "logs/a.jsonl": text, ... }).
const roots = [];
function tree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "token-count-check-"));
  roots.push(root);
  for (const dir of ["logs", "status", "outside"]) fs.mkdirSync(path.join(root, dir));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
  return { root, logs: path.join(root, "logs"), status: path.join(root, "status") };
}
const listAll = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).sort();

// The shared fixture: a builder agent on the ticket's branch (two calls, one
// streamed over two lines), the main thread, and an agent on another ticket.
const BASE = {
  "logs/s1.jsonl": jsonl(
    user({}),
    assistant({ id: "m1", model: "claude-opus-x", use: usage(100, 50, 7, 3) }),
    assistant({ id: "m9", branch: OTHER, model: "claude-opus-x" }),
  ),
  "logs/s1/subagents/agent-a1.jsonl": jsonl(
    user({ agentId: "a1" }),
    assistant({ agentId: "a1", id: "m2", use: usage(20, 1) }),
    assistant({ agentId: "a1", id: "m2", use: usage(20, 8) }),
    assistant({ agentId: "a1", id: "m3", branch: "worktree-agent-tmp", use: usage(30, 4, 2, 1000) }),
  ),
  "logs/s1/subagents/agent-a1.meta.json": JSON.stringify({ agentType: "agent-roster:implementer-engine", note: SECRET }),
  "logs/s1/subagents/agent-b2.jsonl": jsonl(assistant({ agentId: "b2", id: "m4", branch: OTHER })),
};
const base = tree(BASE);
const result = countTokens(readLogs(base.logs).records, TICKET);
const agent = (id) => result.agents.find((a) => a.agentId === id) ?? {};

// [behaviour, got, expected]
const CASES = [
  ["an agent's calls are counted once per message id", agent("a1").calls, 2],
  ["an agent's input tokens are summed over its calls", agent("a1").inputTokens, 50],
  ["a streamed message counts its largest output", agent("a1").outputTokens, 12],
  ["cache writes are summed", agent("a1").cacheCreationTokens, 2],
  ["an agent seen on the ticket's branch counts on any branch", agent("a1").cacheReadTokens, 1000],
  ["cache reads are summed over agents", result.total.cacheReadTokens, 1003],
  ["an agent type comes from its meta file", agent("a1").agentType, "agent-roster:implementer-engine"],
  ["the model is recorded", agent("a1").model, "claude-sonnet-x"],
  ["the main thread counts only on the ticket's branch", agent("main").calls, 1],
  ["the main thread is typed main", agent("main").agentType, "main"],
  ["an agent on another ticket is left out", result.agents.some((a) => a.agentId === "b2"), false],
  ["the total sums every agent", result.total.inputTokens, 150],
  ["the total counts every call", result.total.calls, 3],
  ["agents are listed in id order", result.agents.map((a) => a.agentId).join(","), "a1,main"],
  ["the result never holds message text", JSON.stringify(result).includes(SECRET), false],
  ["the read records never hold message text", JSON.stringify(readLogs(base.logs)).includes(SECRET), false],
];

// Cases that need their own logs.
const one = (files) => countTokens(readLogs(tree(files).logs).records, TICKET);
CASES.push(
  ["an agent type on the line is used without a meta file",
    one({ "logs/x.jsonl": jsonl(assistant({ agentId: "c3", id: "m", extra: { agentType: "lookup" } })) }).agents[0]?.agentType,
    "lookup"],
  ["an agent with no type is unknown", one({ "logs/x.jsonl": jsonl(assistant({ agentId: "c3", id: "m" })) }).agents[0]?.agentType,
    "unknown"],
  ["a synthetic message is not a call",
    one({ "logs/x.jsonl": jsonl(assistant({ id: "m", model: "<synthetic>", use: usage(0, 0) })) }).total.calls, 0],
  ["a line that is not JSON is skipped and counted", readLogs(tree({ "logs/x.jsonl": jsonl("{not json", user({})) }).logs).skipped, 1],
  ["the ticket matches only the branch's ticket part",
    one({ "logs/x.jsonl": jsonl(assistant({ id: "m", branch: `sam/feature-${TICKET}/x` })) }).total.calls, 0],
  ["files that are not .jsonl are not read",
    one({ "logs/x.txt": jsonl(assistant({ id: "m" })) }).total.calls, 0],
);

// The script as a whole: what it saves and prints, and where it writes.
const runIn = (t) => run({ logs: t.logs, status: t.status, ticket: TICKET });
const saved = tree(BASE);
const before = listAll(saved.root);
const printed = runIn(saved);
const after = listAll(saved.root);
const savedText = fs.readFileSync(path.join(saved.status, `${TICKET}-tokens.json`), "utf8");
const throws = (fn) => {
  try {
    fn();
    return "no error";
  } catch (error) {
    return error.message.split(":")[0];
  }
};
const cli = execFileSync(process.execPath, [SCRIPT, "--ticket", TICKET, "--logs", saved.logs, "--status", saved.status],
  { encoding: "utf8" });
const imports = [...fs.readFileSync(SCRIPT, "utf8").matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
CASES.push(
  ["it saves the numbers as <ticket>-tokens.json in the status folder", after.filter((f) => !before.includes(f)).join(","),
    path.join("status", `${TICKET}-tokens.json`)],
  ["it writes nothing else", after.length - before.length, 1],
  ["the saved file holds the counts", JSON.parse(savedText).total.calls, 3],
  ["the saved file never holds message text", savedText.includes(SECRET), false],
  ["the printed summary never holds message text", printed.includes(SECRET), false],
  ["the command's output never holds message text", cli.includes(SECRET), false],
  ["the command prints the total", /total\s+3 calls/.test(cli), true],
  ["it imports only fs, path and url, so it cannot reach the network", imports.sort().join(","), "node:fs,node:path,node:url"],
  ["it never calls fetch", /\bfetch\s*\(/.test(fs.readFileSync(SCRIPT, "utf8")), false],
  ["a ticket id with a slash is refused", throws(() => run({ ...saved, ticket: "../x" })), "bad ticket id"],
  ["a missing status folder is refused", throws(() => run({ ...saved, status: path.join(saved.root, "nope"), ticket: TICKET })),
    "no status folder"],
  ["a missing log folder is refused", throws(() => run({ ...saved, logs: path.join(saved.root, "nope"), ticket: TICKET })),
    "no log folder"],
  ["a ticket with no agent use is refused", throws(() => run({ ...saved, ticket: "999" })), "no agent use found"],
);
const linked = tree(BASE);
fs.symlinkSync(path.join(linked.root, "outside", "target.json"), path.join(linked.status, `${TICKET}-tokens.json`));
CASES.push(["it refuses to write through a link", throws(() => runIn(linked)), "not a plain file"]);
CASES.push(["nothing is written outside the status folder", fs.readdirSync(path.join(linked.root, "outside")).length, 0]);

let failed = 0;
for (const [behaviour, got, expected] of CASES) {
  const ok = got === expected;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${behaviour}${ok ? "" : `: got ${got}, expected ${expected}`}`);
}
for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
console.log(failed === 0 ? `\nAll ${CASES.length} cases pass.` : `\n${failed} of ${CASES.length} cases failed.`);
process.exitCode = failed === 0 ? 0 : 1;
