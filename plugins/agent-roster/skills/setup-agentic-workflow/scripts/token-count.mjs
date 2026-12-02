#!/usr/bin/env node
// Counts one ticket's agent token use from Claude Code's local session logs,
// and saves the numbers in the status folder.
//
//   node scripts/token-count.mjs --ticket <id> --logs <log folder> --status <status folder>
//
// <log folder> is the folder Claude Code keeps this repo's session logs in
// (the one that holds the ownership registry); it reads every *.jsonl file
// under it. A line counts when its git branch is `<user>/<ticket>/<...>`, and
// every line of an agent (agentId) that was ever on such a branch counts. The
// main thread's lines count as agent `main`.
//
// From each line it keeps only: agentId, agentType, gitBranch, the message's
// id and model, and its token usage. Agent types also come from the
// `agentType` field of an `agent-<id>.meta.json` file. It never keeps, prints
// or saves message text. It writes one file, <status folder>/<ticket>-tokens.json,
// and nothing else. It makes no network call. No dependencies. Installed by
// setup-agentic-workflow.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Ticket ids as branch names write them (docs/agents/issue-tracker.md).
const TICKET_ID = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const META = /^agent-(.+)\.meta\.json$/;
const MAIN = "main";
const USAGE = {
  inputTokens: "input_tokens",
  outputTokens: "output_tokens",
  cacheCreationTokens: "cache_creation_input_tokens",
  cacheReadTokens: "cache_read_input_tokens",
};

const str = (v) => (typeof v === "string" && v !== "" ? v : undefined);
const num = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);

// The fields one parsed log line may give, and nothing else.
export function pick(line) {
  const record = { agentId: str(line?.agentId), agentType: str(line?.agentType), branch: str(line?.gitBranch) };
  const message = line?.message;
  if (line?.type === "assistant" && message && typeof message === "object" && message.usage
    && typeof message.usage === "object") {
    record.model = str(message.model) ?? "unknown";
    record.callId = str(message.id) ?? str(line.requestId) ?? str(line.uuid);
    record.usage = Object.fromEntries(Object.entries(USAGE).map(([k, field]) => [k, num(message.usage[field])]));
  }
  return record;
}

// Every *.jsonl line under `dir`, as picked records, and the count of lines
// that are not JSON. Agent types from meta files are added to their records.
export function readLogs(dir) {
  const records = [];
  const types = new Map();
  let skipped = 0;
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath ?? entry.path, entry.name);
    const meta = META.exec(entry.name);
    if (meta) {
      try {
        const type = str(JSON.parse(fs.readFileSync(file, "utf8"))?.agentType);
        if (type) types.set(meta[1], type);
      } catch {
        skipped += 1;
      }
      continue;
    }
    if (!entry.name.endsWith(".jsonl")) continue;
    for (const text of fs.readFileSync(file, "utf8").split("\n")) {
      if (text.trim() === "") continue;
      try {
        records.push(pick(JSON.parse(text)));
      } catch {
        skipped += 1;
      }
    }
  }
  for (const r of records) r.agentType ??= r.agentId ? types.get(r.agentId) : undefined;
  return { records, skipped };
}

const onTicket = (branch, ticket) => branch?.split("/")[1] === ticket;
const zero = () => ({ calls: 0, ...Object.fromEntries(Object.keys(USAGE).map((k) => [k, 0])) });

// Per agent and model: calls (one per message id) and token sums. A message
// streamed over several lines counts once, with the largest value of each field.
export function countTokens(records, ticket) {
  const agents = new Set(records.filter((r) => r.agentId && onTicket(r.branch, ticket)).map((r) => r.agentId));
  const types = new Map();
  const calls = new Map();
  for (const r of records) {
    const id = r.agentId ?? MAIN;
    if (r.agentType) types.set(id, r.agentType);
    const counted = r.agentId ? agents.has(r.agentId) : onTicket(r.branch, ticket);
    if (!counted || !r.usage || r.model === "<synthetic>") continue;
    const key = JSON.stringify([id, r.model, r.callId]);
    const seen = calls.get(key);
    if (!seen) calls.set(key, { agentId: id, model: r.model, usage: { ...r.usage } });
    else for (const k of Object.keys(USAGE)) seen.usage[k] = Math.max(seen.usage[k], r.usage[k]);
  }
  const rows = new Map();
  const total = zero();
  for (const { agentId, model, usage } of calls.values()) {
    const key = JSON.stringify([agentId, model]);
    if (!rows.has(key)) {
      rows.set(key, { agentId, agentType: agentId === MAIN ? MAIN : types.get(agentId) ?? "unknown", model, ...zero() });
    }
    const row = rows.get(key);
    row.calls += 1;
    total.calls += 1;
    for (const k of Object.keys(USAGE)) {
      row[k] += usage[k];
      total[k] += usage[k];
    }
  }
  const sorted = [...rows.values()].sort((a, b) => (a.agentId + a.model).localeCompare(b.agentId + b.model));
  return { ticket, agents: sorted, total };
}

const line = (who, n) => `${who}  ${n.calls} calls, ${n.inputTokens} in, ${n.outputTokens} out, `
  + `${n.cacheCreationTokens} cache write, ${n.cacheReadTokens} cache read`;

// Count, save <status>/<ticket>-tokens.json, and return the summary to print.
export function run({ logs, status, ticket }) {
  if (!TICKET_ID.test(ticket ?? "")) throw new Error(`bad ticket id: ${JSON.stringify(ticket)}`);
  if (!logs || !fs.statSync(logs, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`no log folder: ${logs}`);
  if (!status || !fs.statSync(status, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`no status folder: ${status}; the setup skill creates it`);
  }
  const { records, skipped } = readLogs(logs);
  const result = countTokens(records, ticket);
  if (result.total.calls === 0) throw new Error(`no agent use found: ticket ${ticket} in ${logs}`);
  const out = path.join(status, `${ticket}-tokens.json`);
  const existing = fs.lstatSync(out, { throwIfNoEntry: false });
  if (existing && !existing.isFile()) throw new Error(`not a plain file: ${out}`);
  fs.writeFileSync(out, `${JSON.stringify({ ...result, skippedLines: skipped }, null, 2)}\n`);
  const rows = result.agents.map((a) => line(`${a.agentId}  ${a.agentType}  ${a.model}`, a));
  return [...rows, line("total", result.total), `skipped lines: ${skipped}`, `saved: ${out}`].join("\n");
}

function main(args) {
  const value = (flag) => {
    const at = args.indexOf(flag);
    if (at === -1 || !args[at + 1]) throw new Error(`${flag} needs a value`);
    return args[at + 1];
  };
  console.log(run({ ticket: value("--ticket"), logs: value("--logs"), status: value("--status") }));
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
    process.stderr.write(`token-count: ${error.message}\n`);
    process.exitCode = 2;
  }
}
