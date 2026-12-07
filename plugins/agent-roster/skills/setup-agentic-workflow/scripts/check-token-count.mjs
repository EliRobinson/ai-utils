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
import { NO_LIST, countTokens, readAgentList, readLogs, run } from "./token-count.mjs";

const SCRIPT = fileURLToPath(new URL("./token-count.mjs", import.meta.url));
// Message text in the fixtures. It must never reach the output or the saved file.
const SECRET = "SECRET-MESSAGE-TEXT-do-not-copy";
const TICKET = "73";
const BRANCH = `sam/${TICKET}/status-and-cost`;
const OTHER = "sam/80/other-work";

// One assistant line, the shape Claude Code writes, with message text in it.
let lineNumber = 0;
const usage = (input, output, write = 0, read = 0) => ({
  input_tokens: input, output_tokens: output, cache_creation_input_tokens: write, cache_read_input_tokens: read,
});
const assistant = ({ agentId, branch = BRANCH, model = "claude-sonnet-x", id, use = usage(10, 5), extra = {} }) => ({
  type: "assistant", sessionId: "s1", uuid: `u-${(lineNumber += 1)}`, gitBranch: branch, cwd: "/w",
  ...(agentId ? { agentId, isSidechain: true } : {}),
  message: { id, role: "assistant", model, usage: use, content: [{ type: "text", text: SECRET }] },
  ...extra,
});
const user = ({ agentId, branch = BRANCH }) => ({
  type: "user", sessionId: "s1", gitBranch: branch, ...(agentId ? { agentId } : {}),
  message: { role: "user", content: `${SECRET} in a prompt` },
});
const at = (timestamp, line) => ({ ...line, timestamp });
const jsonl = (...lines) => lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n") + "\n";

// A temporary root holding the log folder `proj/` (with `proj/status/`) and a
// sibling `outside/`, filled from `files` (paths relative to the log folder).
const roots = [];
function tree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "token-count-check-"));
  roots.push(root);
  const logs = path.join(root, "proj");
  for (const dir of [logs, path.join(logs, "status"), path.join(root, "outside")]) fs.mkdirSync(dir);
  fs.writeFileSync(path.join(logs, "ACTIVE-OWNERSHIP.md"), "# registry\n");
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(logs, rel)), { recursive: true });
    fs.writeFileSync(path.join(logs, rel), text);
  }
  return { root, logs, status: path.join(logs, "status") };
}
const listAll = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).sort();
const throwsAsync = async (fn) => {
  try {
    await fn();
    return "no error";
  } catch (error) {
    return error.message.split(":")[0];
  }
};

// The shared fixture: a builder agent on the ticket's branch (two calls, one
// streamed over two lines), the main thread, an agent on another ticket, and a
// reviewer that ran only on main.
const BASE = {
  "s1.jsonl": jsonl(
    user({}),
    assistant({ id: "m1", model: "claude-opus-x", use: usage(100, 50, 7, 3) }),
    assistant({ id: "m9", branch: OTHER, model: "claude-opus-x" }),
  ),
  "s1/subagents/agent-a1.jsonl": jsonl(
    user({ agentId: "a1" }),
    assistant({ agentId: "a1", id: "m2", use: usage(20, 1) }),
    assistant({ agentId: "a1", id: "m2", use: usage(20, 8) }),
    assistant({ agentId: "a1", id: "m3", branch: "worktree-agent-tmp", use: usage(30, 4, 2, 1000) }),
  ),
  "s1/subagents/agent-a1.meta.json": JSON.stringify({ agentType: "agent-roster:implementer-engine", note: SECRET }),
  "s1/subagents/agent-b2.jsonl": jsonl(assistant({ agentId: "b2", id: "m4", branch: OTHER })),
  "s1/subagents/agent-r5.jsonl": jsonl(assistant({ agentId: "r5", id: "m5", branch: "main", use: usage(40, 2) })),
};
const CASES = [];
const DIR_LIST = `status/${TICKET}-agents.txt`;

try {
  const base = tree(BASE);
  const read = await readLogs(base.logs);
  const result = countTokens(read, TICKET);
  const agent = (id) => result.agents.find((a) => a.agentId === id) ?? {};
  const withList = (ids) => countTokens(read, TICKET, new Set(ids));
  const one = async (files) => countTokens(await readLogs(tree(files).logs), TICKET);

  // [behaviour, got, expected]
  CASES.push(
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
    ["agents are listed by id, then model", result.agents.map((a) => a.agentId).join(","), "a1,main"],
    ["the result never holds message text", JSON.stringify(result).includes(SECRET), false],
    ["the read records never hold message text", JSON.stringify(read.records).includes(SECRET), false],
    // The agent list.
    ["an agent only on main that is in the list is counted",
      withList(["r5"]).agents.some((a) => a.agentId === "r5"), true],
    ["an agent only on main that is not in the list is left out",
      withList(["a1"]).agents.some((a) => a.agentId === "r5"), false],
    ["the count says how many agents came from the list", withList(["r5", "a1"]).agentsFromList, 2],
    ["the count says how many agents came from the branch only", withList(["r5"]).agentsFromBranchOnly, 1],
    ["with no list the count says only the branch counted", result.notes.includes(NO_LIST), true],
    ["with a list there is no missing-list note", withList([]).notes.includes(NO_LIST), false],
    ["the count names the known limits", result.notes.length, 3],
  );

  // Context: first call and peak, per agent row.
  const ctx = async (files, id) => (await one(files)).agents.find((a) => a.agentId === id) ?? {};
  const calls = (...lines) => ({ "x.jsonl": jsonl(...lines) });
  const early = at("2026-01-01T10:00:00Z", assistant({ agentId: "c3", id: "e", use: usage(1, 1, 20, 300) }));
  const late = at("2026-01-01T11:00:00Z", assistant({ agentId: "c3", id: "l", use: usage(2, 1, 40, 700) }));
  const bare = (id, use) => assistant({ agentId: "c3", id, use });
  CASES.push(
    ["first context is the earliest timestamp, not file order", (await ctx(calls(late, early), "c3")).firstContext, 321],
    ["peak context is the largest call", (await ctx(calls(early, late), "c3")).peakContext, 742],
    ["a streamed message counts once, with merged fields, in the peak",
      (await ctx(calls(at("2026-01-01T10:00:00Z", assistant({ agentId: "c3", id: "s", use: usage(5, 1, 0, 10) })),
        at("2026-01-01T10:00:01Z", assistant({ agentId: "c3", id: "s", use: usage(5, 9, 100, 10) }))), "c3")).peakContext, 115],
    ["lines with no timestamp use read order for the first call",
      (await ctx(calls(bare("a", usage(1, 1, 0, 10)), bare("b", usage(1, 1, 0, 500))), "c3")).firstContext, 11],
    ["a call with a timestamp comes before one without, whatever the file order",
      (await ctx(calls(bare("a", usage(1, 1, 0, 10)), late), "c3")).firstContext, 742],
    ["a call with a timestamp comes before one without, with the timestamped call first in the file",
      (await ctx(calls(late, bare("a", usage(1, 1, 0, 10))), "c3")).firstContext, 742],
    ["context sums input, cache write and cache read, not output", agent("a1").peakContext, 1032],
    ["the main thread gets a first context", agent("main").firstContext, 110],
    ["the main thread gets a peak context", agent("main").peakContext, 110],
  );
  // Cases that need their own logs.
  CASES.push(
    ["an agent type on the line is used without a meta file",
      (await one({ "x.jsonl": jsonl(assistant({ agentId: "c3", id: "m", extra: { agentType: "lookup" } })) })).agents[0]?.agentType,
      "lookup"],
    ["an agent with no type is unknown",
      (await one({ "x.jsonl": jsonl(assistant({ agentId: "c3", id: "m" })) })).agents[0]?.agentType, "unknown"],
    ["a synthetic message is not a call",
      (await one({ "x.jsonl": jsonl(assistant({ id: "m", model: "<synthetic>", use: usage(0, 0) })) })).total.calls, 0],
    ["a line that is not JSON is skipped and counted",
      (await readLogs(tree({ "x.jsonl": jsonl("{not json", user({})) }).logs)).skipped, 1],
    ["the ticket matches only the branch's ticket part",
      (await one({ "x.jsonl": jsonl(assistant({ id: "m", branch: `sam/feature-${TICKET}/x` })) })).total.calls, 0],
    ["files that are not .jsonl are not read", (await one({ "x.txt": jsonl(assistant({ id: "m" })) })).total.calls, 0],
  );

  // The script as a whole: what it saves and prints, and where it writes.
  const saved = tree({ ...BASE, [DIR_LIST]: "r5\n\n" });
  const before = listAll(saved.root);
  const printed = await run({ status: saved.status, ticket: TICKET });
  const after = listAll(saved.root);
  const savedText = fs.readFileSync(path.join(saved.status, `${TICKET}-tokens.json`), "utf8");
  const cli = execFileSync(process.execPath, [SCRIPT, "--ticket", TICKET, "--status", saved.status], { encoding: "utf8" });
  const source = fs.readFileSync(SCRIPT, "utf8");
  const imports = [...source.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
  const unlisted = tree(BASE);
  CASES.push(
    ["it saves the numbers as <ticket>-tokens.json in the status folder", after.filter((f) => !before.includes(f)).join(","),
      path.join("proj", "status", `${TICKET}-tokens.json`)],
    ["it writes nothing else", after.length - before.length, 1],
    ["the saved file holds the counts", JSON.parse(savedText).total.calls, 4],
    ["the list file adds its agents", JSON.parse(savedText).agentsFromList, 1],
    ["the saved file never holds message text", savedText.includes(SECRET), false],
    ["the printed summary never holds message text", printed.includes(SECRET), false],
    ["the command's output never holds message text", cli.includes(SECRET), false],
    ["the command prints each agent's first and peak context", /a1 .*first context 20, peak 1032/.test(cli), true],
    ["the saved file holds the peak context", JSON.parse(savedText).agents.find((a) => a.agentId === "a1").peakContext, 1032],
    ["the command prints the total", /total\s+4 calls/.test(cli), true],
    ["the command says where the agents came from", cli.includes("agents: 1 from the list, 1 from the branch only"), true],
    ["a missing list prints its note", (await run({ status: unlisted.status, ticket: TICKET })).includes(`note: ${NO_LIST}`), true],
    ["it imports only fs, path, readline and url, so it cannot reach the network", imports.sort().join(","),
      "node:fs,node:path,node:readline,node:url"],
    ["it loads no other module", /\bimport\s*\(|\brequire\s*\(/.test(source), false],
    ["it never calls fetch", /\bfetch\s*\(/.test(source), false],
    ["a ticket id with a slash is refused", await throwsAsync(() => run({ status: saved.status, ticket: "../x" })), "bad ticket id"],
    ["a missing status folder is refused",
      await throwsAsync(() => run({ status: path.join(saved.root, "nope"), ticket: TICKET })), "no status folder"],
    ["a ticket with no agent use is refused", await throwsAsync(() => run({ status: saved.status, ticket: "999" })),
      "no agent use found"],
  );
  const linked = tree(BASE);
  fs.symlinkSync(path.join(linked.root, "outside", "target.json"), path.join(linked.status, `${TICKET}-tokens.json`));
  CASES.push(["it refuses to write through a link",
    await throwsAsync(() => run({ status: linked.status, ticket: TICKET })), "not a plain file"]);
  CASES.push(["nothing is written outside the status folder", fs.readdirSync(path.join(linked.root, "outside")).length, 0]);
  const linkedList = tree(BASE);
  fs.writeFileSync(path.join(linkedList.root, "outside", "ids.txt"), "r5\n");
  fs.symlinkSync(path.join(linkedList.root, "outside", "ids.txt"), path.join(linkedList.status, `${TICKET}-agents.txt`));
  CASES.push(["it refuses a linked agent list",
    await throwsAsync(() => run({ status: linkedList.status, ticket: TICKET })), "not a plain file"]);
  const odd = tree({ [DIR_LIST]: "r5\n../x\nid with space\n# note\n  a1  \n" });
  CASES.push(["odd lines in the agent list are ignored",
    [...readAgentList(path.join(odd.logs, DIR_LIST))].sort().join(","), "a1,r5"]);
  const noRegistry = tree(BASE);
  fs.rmSync(path.join(noRegistry.logs, "ACTIVE-OWNERSHIP.md"));
  CASES.push(["it refuses a status folder whose parent holds no ownership registry",
    await throwsAsync(() => run({ status: noRegistry.status, ticket: TICKET })), "no ownership registry"]);
  const fifo = tree(BASE);
  try {
    execFileSync("mkfifo", [path.join(fifo.status, `${TICKET}-tokens.json`)]);
    CASES.push(["it refuses to write to a FIFO without hanging",
      await throwsAsync(() => run({ status: fifo.status, ticket: TICKET })), "not a plain file"]);
  } catch (error) {
    console.log(`skip the FIFO case: mkfifo failed (${error.code ?? error.message})`);
  }
} finally {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
}

let failed = 0;
for (const [behaviour, got, expected] of CASES) {
  const ok = got === expected;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${behaviour}${ok ? "" : `: got ${got}, expected ${expected}`}`);
}
console.log(failed === 0 ? `\nAll ${CASES.length} cases pass.` : `\n${failed} of ${CASES.length} cases failed.`);
process.exitCode = failed === 0 ? 0 : 1;
