#!/usr/bin/env node
// Counts one ticket's agent token use from Claude Code's local session logs,
// and saves the numbers in the status folder.
//
//   node scripts/token-count.mjs --ticket <id> --status <status folder>
//
// The log folder is the status folder's parent: the folder that holds the
// ownership registry, where Claude Code keeps the repo's session logs. It
// refuses to run when that folder holds no ACTIVE-OWNERSHIP.md, and reads
// every *.jsonl file under it, one line at a time.
//
// An agent counts when its id is in <status folder>/<ticket>-agents.txt (one
// id per line; the coordinator adds each agent it starts for the ticket), or
// when any of its lines is on the ticket's branch, `<user>/<ticket>/<...>`.
// The main thread's lines count, as agent `main`, only on that branch. With no
// list, only the branch counts, and the result says so.
//
// Each agent row also has two context sizes, numbers only: `firstContext`, the
// context of the agent's earliest call (by the line's timestamp, or by log read
// order when a line has none), and `peakContext`, its largest call. The context
// of one call is its input, cache write and cache read tokens added together.
//
// Known limits, also in the result: chats started in a worktree log under
// another project folder and are not counted, and every `no-ticket` branch
// shares one count.
//
// From each line it keeps only: agentId, agentType, gitBranch, timestamp, the
// message's id and model, and its token usage. It never keeps, prints or saves message
// text. It writes one file, <status folder>/<ticket>-tokens.json, and nothing
// else. It makes no network call. No dependencies. Installed by
// setup-agentic-workflow.

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

// Ticket ids as branch names write them (docs/agents/issue-tracker.md).
const TICKET_ID = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const META = /^agent-(.+)\.meta\.json$/;
const AGENT_ID = /^[A-Za-z0-9_-]+$/;
// The ownership registry: the log folder must hold it.
const REGISTRY = "ACTIVE-OWNERSHIP.md";
const MAIN = "main";
const USAGE = {
  inputTokens: "input_tokens",
  outputTokens: "output_tokens",
  cacheCreationTokens: "cache_creation_input_tokens",
  cacheReadTokens: "cache_read_input_tokens",
};
export const LIMITS = [
  "chats started in a worktree log under another project folder and are not counted",
  "every no-ticket branch shares one count",
];
export const NO_LIST = "no agent list: only agents seen on the ticket's branch are counted";

const str = (v) => (typeof v === "string" && v !== "" ? v : undefined);
const num = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);

// The fields one parsed log line may give, and nothing else.
export function pick(line) {
  const record = { agentId: str(line?.agentId), agentType: str(line?.agentType), branch: str(line?.gitBranch),
    timestamp: str(line?.timestamp) };
  const message = line?.message;
  if (line?.type === "assistant" && message && typeof message === "object" && message.usage
    && typeof message.usage === "object") {
    record.model = str(message.model) ?? "unknown";
    record.callId = str(message.id) ?? str(line.requestId) ?? str(line.uuid);
    record.usage = Object.fromEntries(Object.entries(USAGE).map(([k, field]) => [k, num(message.usage[field])]));
  }
  return record;
}

// Every *.jsonl line under `dir` as a picked record (with no agentType), each
// agent's type (from its lines or its agent-<id>.meta.json), and the count of
// lines and meta files that are not JSON.
export async function readLogs(dir) {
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
        if (type && !types.has(meta[1])) types.set(meta[1], type);
      } catch {
        skipped += 1;
      }
      continue;
    }
    if (!entry.name.endsWith(".jsonl")) continue;
    const lines = readline.createInterface({ input: fs.createReadStream(file, "utf8"), crlfDelay: Infinity });
    for await (const text of lines) {
      if (text.trim() === "") continue;
      let record;
      try {
        record = pick(JSON.parse(text));
      } catch {
        skipped += 1;
        continue;
      }
      const { agentType, ...rest } = record;
      if (rest.agentId && agentType) types.set(rest.agentId, agentType);
      records.push(rest);
    }
  }
  return { records, types, skipped };
}

// Open `file` with `flags`, refusing a link, a FIFO or anything that is not a
// plain file. Returns the descriptor, or null when the file is missing and
// `missingOk` is set.
function openPlain(file, flags, missingOk = false) {
  const { O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  let fd;
  try {
    fd = fs.openSync(file, flags | O_NOFOLLOW | O_NONBLOCK, 0o600);
  } catch (error) {
    if (missingOk && error.code === "ENOENT") return null;
    if (["ELOOP", "EISDIR", "EMLINK", "ENXIO"].includes(error.code)) throw new Error(`not a plain file: ${file}`);
    throw error;
  }
  if (!fs.fstatSync(fd).isFile()) {
    fs.closeSync(fd);
    throw new Error(`not a plain file: ${file}`);
  }
  return fd;
}

// The agent ids in a list file, or null when there is no list. Lines that are
// not an id (letters, digits, `_` and `-`) are ignored.
export function readAgentList(file) {
  const fd = openPlain(file, fs.constants.O_RDONLY, true);
  if (fd === null) return null;
  let text;
  try {
    text = fs.readFileSync(fd, "utf8");
  } finally {
    fs.closeSync(fd);
  }
  return new Set(text.split(/\r?\n/).map((l) => l.trim()).filter((l) => AGENT_ID.test(l)));
}

const onTicket = (branch, ticket) => branch?.split("/")[1] === ticket;
const contextOf = (u) => u.inputTokens + u.cacheCreationTokens + u.cacheReadTokens;
// Whether call `a` came before call `b`: by timestamp when both have a valid
// one and they differ, else by log read order.
function earlier(a, b) {
  const ta = Date.parse(a.timestamp);
  const tb = Date.parse(b.timestamp);
  return Number.isNaN(ta) || Number.isNaN(tb) || ta === tb ? a.order < b.order : ta < tb;
}
const zero = () => ({ calls: 0, ...Object.fromEntries(Object.keys(USAGE).map((k) => [k, 0])) });

// Per agent and model: calls (one per message id) and token sums. A message
// streamed over several lines counts once, with the largest value of each
// field. `listed` is the set of agent ids from the list, or null.
export function countTokens({ records, types }, ticket, listed = null) {
  const onBranch = new Set(records.filter((r) => r.agentId && onTicket(r.branch, ticket)).map((r) => r.agentId));
  const counts = (id) => onBranch.has(id) || Boolean(listed?.has(id));
  const calls = new Map();
  for (const [order, r] of records.entries()) {
    const counted = r.agentId ? counts(r.agentId) : onTicket(r.branch, ticket);
    if (!counted || !r.usage || r.model === "<synthetic>") continue;
    const id = r.agentId ?? MAIN;
    const key = JSON.stringify([id, r.model, r.callId]);
    const seen = calls.get(key);
    if (!seen) calls.set(key, { agentId: id, model: r.model, usage: { ...r.usage }, timestamp: r.timestamp, order });
    else {
      for (const k of Object.keys(USAGE)) seen.usage[k] = Math.max(seen.usage[k], r.usage[k]);
      if (earlier({ timestamp: r.timestamp, order }, seen)) Object.assign(seen, { timestamp: r.timestamp, order });
    }
  }
  const rows = new Map();
  const total = zero();
  const firsts = new Map();
  for (const { agentId, model, usage, timestamp, order } of calls.values()) {
    const key = JSON.stringify([agentId, model]);
    if (!rows.has(key)) {
      rows.set(key, { agentId, agentType: agentId === MAIN ? MAIN : types.get(agentId) ?? "unknown", model, ...zero(), firstContext: 0, peakContext: 0 });
    }
    const row = rows.get(key);
    const call = { timestamp, order };
    if (!firsts.has(key) || earlier(call, firsts.get(key))) {
      firsts.set(key, call);
      row.firstContext = contextOf(usage);
    }
    row.peakContext = Math.max(row.peakContext, contextOf(usage));
    row.calls += 1;
    total.calls += 1;
    for (const k of Object.keys(USAGE)) {
      row[k] += usage[k];
      total[k] += usage[k];
    }
  }
  const agents = [...rows.values()].sort((a, b) => a.agentId.localeCompare(b.agentId) || a.model.localeCompare(b.model));
  const ids = new Set(agents.map((a) => a.agentId).filter((id) => id !== MAIN));
  const fromList = [...ids].filter((id) => listed?.has(id)).length;
  return {
    ticket,
    agents,
    total,
    agentsFromList: fromList,
    agentsFromBranchOnly: ids.size - fromList,
    notes: [...(listed ? [] : [NO_LIST]), ...LIMITS],
  };
}

const line = (who, n) => `${who}  ${n.calls} calls, ${n.inputTokens} in, ${n.outputTokens} out, `
  + `${n.cacheCreationTokens} cache write, ${n.cacheReadTokens} cache read`;

// Write `text` to `file`, refusing a link, a FIFO or anything that is not a
// plain file.
function writePlain(file, text) {
  const { O_WRONLY, O_CREAT, O_TRUNC } = fs.constants;
  const fd = openPlain(file, O_WRONLY | O_CREAT | O_TRUNC);
  try {
    fs.writeSync(fd, text);
  } finally {
    fs.closeSync(fd);
  }
}

// Count, save <status>/<ticket>-tokens.json, and return the summary to print.
export async function run({ status, ticket }) {
  if (!TICKET_ID.test(ticket ?? "")) throw new Error(`bad ticket id: ${JSON.stringify(ticket)}`);
  if (!status || !fs.statSync(status, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`no status folder: ${status}; the setup skill creates it`);
  }
  const logs = path.dirname(path.resolve(status));
  if (!fs.lstatSync(path.join(logs, REGISTRY), { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`no ownership registry: ${path.join(logs, REGISTRY)}; --status must be the status folder next to it`);
  }
  const listed = readAgentList(path.join(status, `${ticket}-agents.txt`));
  const logsRead = await readLogs(logs);
  const result = countTokens(logsRead, ticket, listed);
  if (result.total.calls === 0) throw new Error(`no agent use found: ticket ${ticket} in ${logs}`);
  const out = path.join(status, `${ticket}-tokens.json`);
  writePlain(out, `${JSON.stringify({ ...result, skippedLines: logsRead.skipped }, null, 2)}\n`);
  const rows = result.agents.map((a) => `${line(`${a.agentId}  ${a.agentType}  ${a.model}`, a)}, `
    + `first context ${a.firstContext}, peak ${a.peakContext}`);
  return [
    ...rows,
    line("total", result.total),
    `agents: ${result.agentsFromList} from the list, ${result.agentsFromBranchOnly} from the branch only`,
    ...result.notes.map((n) => `note: ${n}`),
    `skipped lines: ${logsRead.skipped}`,
    `saved: ${out}`,
  ].join("\n");
}

async function main(args) {
  const value = (flag) => {
    const at = args.indexOf(flag);
    if (at === -1 || !args[at + 1]) throw new Error(`${flag} needs a value`);
    return args[at + 1];
  };
  console.log(await run({ ticket: value("--ticket"), status: value("--status") }));
}

const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
};
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`token-count: ${error.message}\n`);
    process.exitCode = 2;
  });
}
