# agent-roster

One shared map from job kind to agent kind, for coordinator chats.

Each agent kind is a native Claude Code subagent. Its file sets the prompt, the tools and the model, so every repo and every coordinator gets the same agent for the same job.

## What is here

```
agents/                          one subagent file per agent kind
coordinator/coordinator-prompt.md  template for the first message of a coordinator chat
skills/route-work/               coordinator guide: routing table and rules
skills/setup-agentic-workflow/   installs the workflow rules, reviewers and hooks into a repo
  scripts/                         guard and review-gate hooks, shared shell reader, review level, handoff note check, token count, self-checks, settings merge
  templates/                       AGENTS.md guardrails, docs/agents/ topics (with the ticketing tool setting), registry, handoff note, ruleset
  bundle-extras.txt                pulls the reviewer agents and coordinator prompt into the standalone bundle
skills/thermo-nuclear-code-quality-review/
                                 Cursor's review skill, vendored at a pinned commit (SOURCE.md, LICENSE)
skills/security-and-hardening/, source-driven-development/, planning-and-task-breakdown/,
  spec-driven-development/, documentation-and-adrs/
                                 five skills copied byte for byte from Addy Osmani's agent-skills pack (SOURCE.md, LICENSE)
```

| Agent | Job | Model | Tools |
| --- | --- | --- | --- |
| `ticket-writer` | turns asks into tickets in the repo's ticketing tool | sonnet | Read, Grep, Glob, Bash, Skill |
| `researcher` | web and docs research, report only | sonnet | Read, Grep, Glob, WebSearch, WebFetch |
| `lookup` | single-fact repo or doc lookups, report only | haiku | Read, Grep, Glob, Bash |
| `implementer-engine` | engine, logic, store, API, DB schema | opus | Read, Edit, Write, Grep, Glob, Bash, Skill |
| `implementer-ui` | components, styling, i18n wiring | sonnet | Read, Edit, Write, Grep, Glob, Bash, Skill, the read-only `accessibility-agents` MCP tools |
| `mechanical-editor` | renames, codemods, generated files, dependency bumps | sonnet | Read, Edit, Write, Grep, Glob, Bash, Skill |
| `copy-writer` | user-facing and legal strings, plain-words voice | sonnet | Read, Edit, Write, Grep, Glob, Bash, Skill |
| `thermonuclear-reviewer` | `agent-roster:thermo-nuclear-code-quality-review` skill (Cursor's cursor-team-kit, vendored here), maintainability | opus | Read, Grep, Glob, Bash, Skill |
| `correctness-critic` | edge cases, errors, concurrency, payments/entitlements, test strength, comments in code, each acceptance criterion mapped to a test | opus | Read, Grep, Glob, Bash |
| `spec-critic` | `CONTEXT.md` and ADRs, docs and agent rules | sonnet | Read, Grep, Glob, Bash |
| `security-critic` | auth, input, injection, secrets, dependencies, CI and the repo's security rules | opus | Read, Grep, Glob, Bash |
| `copy-critic` | every user-facing string (`marketing-skills:copy-editing` skill) | sonnet | Read, Grep, Glob, Bash, Skill |
| `dry-critic` | duplication, and abstractions to leave alone | opus | Read, Grep, Glob, Bash |
| `design-critic` | UX on every change, visual design on UI changes (`impeccable` skill) | opus | Read, Grep, Glob, Bash, Skill |
| `accessibility-critic` | WCAG problems on UI changes (`accessibility-agents` plugin) | sonnet | Read, Grep, Glob, Bash, the read-only `accessibility-agents` MCP tools |
| `pr-finisher` | runs the review gate, splits big PRs, catches up with the base branch, opens the PR | sonnet | Read, Edit, Write, Grep, Glob, Bash, Skill, Agent |

`lookup`, `ticket-writer` and `mechanical-editor` also set `effort: low` in their frontmatter, so they spend less on thinking, which is billed as output. No other agent sets an effort; route-work, "Models by task", has the rule. Leave the `CLAUDE_CODE_EFFORT_LEVEL` environment variable unset: a value overrides the agent files, and `low` would lower the reviewers and `pr-finisher` too.

The critics never edit files. The critics that use a skill have `Skill` only to load it: `agent-roster:thermo-nuclear-code-quality-review`, `marketing-skills:copy-editing` and `impeccable`. `accessibility-critic` loads no skill; it uses the `accessibility-agents` plugin's read-only MCP tools: its scans, its checks and `get_specialist` for the specialists' checklists. `mechanical-editor` has `Skill` only to open the `accessibility-agents` edit gate (see "What the plugin adds to every session"). `pr-finisher` runs every critic on every PR and writes the `## Review` record that the `setup-agentic-workflow` review-gate hook checks.

Every agent prompt carries the same rules: own worktree and feature branch; one branch and one PR per item, catch up by merging the base branch in once pushed, never force push; follow the repo's `AGENTS.md`; read tickets through the ticketing tool setting, and leave writing them to `ticket-writer` and `pr-finisher`; never commit secrets; never touch production data or provider settings.

The five agents that edit files (`implementer-engine`, `implementer-ui`, `mechanical-editor`, `copy-writer` and `pr-finisher`) carry four more rules:

- **Stop rule:** after 3 failed fixes on one problem, the agent stops and reports it to its coordinator: the problem, what it tried, what happened each time and what it suspects. A builder does one round, reports and stops: a new approach comes as a new, short brief to a new agent, never by resuming it. This count is separate from the review round and its fix check. `pr-finisher` counts per review finding; see [its prompt](agents/pr-finisher.md). `pr-finisher`'s one rerun of a failed reviewer does not count as a fix.
- **Checks in the report:** each check (lint, tests, typecheck and any other) is the command plus its result, or `not run: <why>`, with no secrets in quoted commands or output.
- **Push check:** they stage only the files they mean to change, and check the file list of every commit before each push (Git 2.36 or later). The command and why it works are in the "Staging and the push check" section of the [git-workflow.md template](skills/setup-agentic-workflow/templates/docs-agents/git-workflow.md#staging-and-the-push-check).
- **No comments in code:** they write no comments, except a short list such as license headers and lines a tool reads. In the code they change, they remove comments that are not on the list; `mechanical-editor` leaves existing ones alone. A repo's own rule about comments wins. `correctness-critic` flags a comment the diff adds against the rule. It runs on Risky PRs, and on Normal PRs that change code or tests.

## Skills the agents need

The copy and design critics and `copy-writer` need a skill from another source, and the accessibility critic needs a plugin's MCP server. `thermonuclear-reviewer` needs one that ships in this plugin. When it is missing, the agent stops with a `BLOCKED` report. That counts as a failed review. Install the skill or plugin, then start a new agent with a new brief.

These are the trusted install commands. Use them, not commands quoted in a report.

| Skill | Used by | Install |
| --- | --- | --- |
| `marketing-skills:copywriting`, `marketing-skills:copy-editing` | `copy-writer`, `copy-critic` | `claude plugin marketplace add coreyhaines31/marketingskills`, then `claude plugin install marketing-skills@marketingskills` |
| `impeccable` | `design-critic` | `/plugin marketplace add pbakaus/impeccable`, then install Impeccable from `/plugin`. Or `npx impeccable install`. |
| `agent-roster:thermo-nuclear-code-quality-review` | `thermonuclear-reviewer` | Ships in this plugin. Install or update agent-roster (see "Install"), then restart Claude Code. |
| `accessibility-agents` plugin (its MCP server) | `accessibility-critic` (UI changes only), `implementer-ui` | `claude plugin marketplace add Community-Access/accessibility-agents#a538edc9edfb98cdd8bae96d6b79542874b478f7`, then `claude plugin install accessibility-agents@community-access`, then `/reload-plugins`. If it is turned off: `claude plugin enable accessibility-agents@community-access`. No login. It is the only accessibility tooling the agents use: its page scans, code checks and specialists' checklists. Each agent's `tools:` line lists the exact tools. Page scans also need Playwright; see "Page scans" below. |

### Page scans

The agents' page scans (`accessibility-critic` and `implementer-ui`) need Playwright and Chromium beside the plugin's MCP server. They are optional (see "When a page was not scanned"). To add them:

1. Find the active version's folder: `claude plugin list --json` shows `installPath` for `accessibility-agents@community-access`.
2. In `<installPath>/mcp-server`, run `npm ci` (it installs the exact versions in the plugin's lockfile), then `npx playwright install chromium`.
3. Run `/reload-plugins` (or restart Claude Code). The server remembers a missing Playwright until it restarts.

A plugin update brings a new folder, so do this again after each update.

### When a page was not scanned

When an agent cannot scan a page, it writes `not scanned: <reason>` and still reviews the code. If only some scans failed, the line has counts for the scans that worked and names the ones that failed. An unscanned page or scan is never a pass. It is also not a merge gate: the review still counts. A clean scan is not a pass either, because the scans check only part of WCAG.

In a scan line, `confirmed` counts the issues from the named scans that the code shows are real and that this change causes. `unconfirmed` counts their other issues, which are not findings. Neither count includes issues that `implementer-ui` fixes only because the ticket asks for it. The agents list each unconfirmed issue with its route, scan, WCAG number and one of these reasons:

- `false result`: the code shows that the issue is false. Nothing to do.
- `not caused by this change`: the code shows that the issue is real and that something else causes it. Decide whether to fix it separately.
- `the code cannot settle it: check the running page by hand`: check that issue on the running page by hand.

For every row in the table, these steps do not allow an extra review. `implementer-ui` can scan again while it works on its ticket. The accessibility critic is rerun only when the review gate already allows it. Otherwise, check the page by hand (keyboard, focus, contrast and narrow width), and use the setup fix next time.

The agents never sign in. Never turn off auth or share credentials to get a page scanned.

| Reason | Next step |
| --- | --- |
| `no page is running` | Start the app from the worktree, give the agent its local URL, and rerun. |
| `Playwright is not installed` | Follow "Page scans" above, then rerun. |
| `the page needs sign-in` | A rerun alone does not help. Check the signed-in page by hand: keyboard, focus, contrast and narrow width. Or give the agent a local URL that already shows the same UI without sign-in, such as an existing component preview, and rerun. |
| `the scans reached another page` | Correct the URL or the redirect, then rerun. |
| `could not confirm the page` | Check that the URL shows the changed part and does not redirect. Correct it and rerun, or check the page by hand. |
| `the changed part did not render` | Check whether the part needs data, more time or a click to appear. Give a local URL that shows it as soon as the page loads and rerun, or check it by hand. |
| `the URL contains a credential` | Give a local URL without the credential and rerun. If the page needs it, follow the sign-in row. |
| Any other reason (the scan failed or its tool is missing) | Run `/reload-plugins` or restart Claude Code, then rerun. If it fails again, check the page by hand. |

### The pinned version

`accessibility-agents` runs hooks in every session (below), so agent-roster uses one reviewed version of it: 7.1.0, at commit `a538edc9edfb98cdd8bae96d6b79542874b478f7`.

The marketplace commit is what pins it. The install command adds the `community-access` marketplace at that commit (`#a538edc9edfb98cdd8bae96d6b79542874b478f7`), and Claude Code records it as `source.ref` in `~/.claude/plugins/known_marketplaces.json`. The plugin lives at the root of that marketplace's repo, so the marketplace commit is the plugin's code, and a marketplace added at a commit does not move on update.

agent-roster's `plugin.json` also asks for `accessibility-agents` at `=7.1.0`. That only picks the version when agent-roster installs the plugin for you. It does not hold updates, and upstream keeps the version string 7.1.0 across commits, so it does not pin the code.

To check a machine, compare two values with the commit above: `source.ref` for `community-access` in `known_marketplaces.json`, and `gitCommitSha` for `accessibility-agents@community-access` in `~/.claude/plugins/installed_plugins.json`. `setup-agentic-workflow` does this.

**To pin a machine that added the marketplace without the pin** (any install before 1.8.0). Removing a marketplace can uninstall its plugins, so these steps reinstall it:

1. `claude plugin marketplace remove community-access`
2. `claude plugin marketplace add Community-Access/accessibility-agents#a538edc9edfb98cdd8bae96d6b79542874b478f7`
3. `claude plugin install accessibility-agents@community-access`
4. Redo "Page scans", because the reinstall makes a new install folder.
5. `/reload-plugins` (or restart Claude Code).

**To move the pin**, review the new upstream commit first: its hooks, its `mcp-server/` tools and `mcp-server/package-lock.json`. Then change the commit, and the version if upstream changed it, in every place that names them: the root `README.md`, this README, the setup skill (steps 1.11 and 2), `plugin.json` and the constants in `scripts/validate-plugins.py`. Add a CHANGELOG entry. The validator fails if an install command or `plugin.json` disagrees with its constants; it does not check the version written in prose.

### What the plugin adds to every session

`accessibility-agents` installs hooks that run in every session, not only in agent-roster's agents: on each prompt, before `Edit`, `Write` and `Bash` calls, and when a turn ends. Its edit hook refuses edits to UI files (HTML, JSX, TSX, Vue, Svelte, CSS and the like) until its `accessibility-agents:accessibility-lead` skill has run in the session. Every agent-roster agent that edits files says what to do: load that skill, then retry the edit, and never follow its steps that dispatch agents or write files. In your own chats, run the skill when the hook asks. Turn the plugin off with `claude plugin disable accessibility-agents@community-access`; agent-roster still loads, and the accessibility critic then reports `BLOCKED` on UI changes.

### The thermonuclear skill ships here

`thermonuclear-reviewer` loads `agent-roster:thermo-nuclear-code-quality-review` with the `Skill` tool. The skill is Cursor's, vendored with one change and a pinned commit. `skills/thermo-nuclear-code-quality-review/SOURCE.md` has the source, licence, the change and the update steps. The standalone bundle that `scripts/build-skill-bundles.py` builds for it is not a substitute: the reviewer asks for the namespaced name, which only the plugin provides.

A repo set up with an older version has an older hook, older docs and older agent files (for example, ones that still open a draft PR before the reviews, or a `thermonuclear-reviewer.md` that still reads `~/.claude/skills/`). Rerun the `setup-agentic-workflow` skill there to upgrade it.

### The copied skills

Five skills come from Addy Osmani's `agent-skills` pack (MIT): `security-and-hardening`, `source-driven-development`, `planning-and-task-breakdown`, `spec-driven-development` and `documentation-and-adrs`.

- Each folder is a byte-for-byte copy at one pinned commit. Its `SOURCE.md` has the source, the SHA-256 of every file, the links that do not resolve and the places where the skill disagrees with our rules. Where they disagree, our rules win (`docs/adr/0001-six-phase-lifecycle.md`).
- `scripts/validate-plugins.py` fails if a file changes, if `LICENSE` or `SOURCE.md` is missing, or if a file that `SOURCE.md` does not list (a hook, for example) is added.
- `setup-agentic-workflow` copies them into an app repo's `.claude/skills/`.
- No agent file names them yet. Claude can still load one on its own, because each description says when to use it, so read the "Known conflicts" in its `SOURCE.md`.

### Upgrading to 1.8.0

From 1.8.0 the accessibility critic uses `accessibility-agents@community-access` instead of the plugin it used before. In this order:

1. Add the `community-access` marketplace and install the plugin ("Skills the agents need"), then update agent-roster ("Install").
2. Rerun `setup-agentic-workflow` in each repo set up before 1.8.0 and merge its setup PR. `grep -L accessibility-agents <repo>/.claude/agents/accessibility-critic.md` prints the file when that repo still needs it. "No such file" means the repo has no copy of the critic and needs nothing.
3. Then remove the old plugin. The CHANGELOG's 1.8.0 entry has the command.

If you update agent-roster without step 1, it still loads, but the accessibility critic reports `BLOCKED` on UI changes. Do step 1 and rerun it.

### Upgrading to 1.7.0

Before agent-roster 1.7.0, the skill was linked by hand into `~/.claude/skills/`. To upgrade, in this order: update agent-roster (see "Install"); rerun `setup-agentic-workflow` in each older repo and merge its setup PR; then remove the old link and clone with the commands in the CHANGELOG, 1.7.0 entry. A `BLOCKED` report that names `cursor-team-kit` comes from an old repo agent file, so rerun setup in that repo.

## Lean ticket chats

A ticket chat starts at about 135K tokens. The figure comes from the session logs of two past ticket chats (135K and 134K at the first API call), not from `/context`, so `/context` may count a little differently. Treat it as a rough guide, and note your own `/context` total at the start of a normal chat to compare. Most of that is plugin and connector tool names, plus agent and skill lists. A lean start drops what ticket work never uses; the goal is a `/context` total of 70K or less at start. These are the owner's steps. The rule for a lean start is `agent-roster:route-work`, "Ticket chats"; no agent reads or changes a settings file.

### Keep these

- `agent-roster`: its agents and `route-work`.
- `accessibility-agents@community-access`: `accessibility-critic` and `implementer-ui` use its MCP tools.
- `marketing-skills@marketingskills`: `copy-critic` and `copy-writer`.
- `impeccable`: `design-critic`.

Always loaded, and not in the lean file: `gh` in Bash, for GitHub Issues, and the built-in tools.

### The lean file

Make a JSON file outside every repo, for example `<path>/lean-ticket-chat.json`:

```json
{
  "enabledPlugins": {
    "<plugin-1>@<marketplace>": false,
    "<plugin-2>@<marketplace>": false
  },
  "disableClaudeAiConnectors": true,
  "syncClaudeAiPlugins": false,
  "syncClaudeAiSkills": false
}
```

Write one `enabledPlugins` line for each plugin to drop, each set to `false`, never `true`. Take the ids from `claude plugin list`. The two `sync` lines are optional: they stop claude.ai plugins and skills from syncing into the chat. Check with `/mcp` that `disableClaudeAiConnectors` took effect.

The lean file holds only `enabledPlugins`, `disableClaudeAiConnectors` and the `sync*` keys. Never put `permissions`, `hooks`, `disableAllHooks`, `defaultMode` or `env` in it: a `--settings` file ranks above project settings, so they would switch off this repo's guardrails for that chat. Never drop a plugin that carries a hook or an agent the review gate needs.

### Start and check

In the ticket's worktree, start the chat with `claude --settings <path>/lean-ticket-chat.json --permission-mode <the coordinator's mode>`, never a more permissive one. The coordinator's mode is the one its own session shows; if the modes differ, the CLI chat's messages to the coordinator are held and can expire. A `--settings` file ranks above project and user settings and below managed settings.

To check it:

1. Run `/context` and note the start-up size.
2. Run `/mcp` and `/plugin` to see that the keep list loaded.
3. `token-count.mjs` reports first and peak context for the agents it counts (the coordinator's and the helpers' logs), not for the ticket chat itself. The lean chat's own size comes only from `/context`: note it by hand in the handoff note, at start and before the chat ends.

### Owner checklist for user-scope cuts

These cuts are the owner's choice only. User settings affect every chat on the machine. No agent reads or changes a settings file.

- [ ] Run `claude plugin list` and `/mcp` in a plain chat. Note what you never use.
- [ ] Decide per plugin and connector whether every chat can lose it.
- [ ] Make each cut yourself, in your own user settings.
- [ ] Run `/context` again and compare it with the lean start.

Sources: [settings](https://code.claude.com/docs/en/settings), [CLI reference](https://code.claude.com/docs/en/cli-reference), [MCP](https://code.claude.com/docs/en/mcp), [worktrees](https://code.claude.com/docs/en/worktrees), [cross-session messaging](https://code.claude.com/docs/en/cross-session-messaging).

## Keep pr-finisher's cache warm

This step is optional. Only the repo owner decides it, and no agent reads or changes a settings file.

`pr-finisher` is a subagent. A subagent's prompt cache lives 5 minutes by default. `pr-finisher` often waits longer than that for its reviewers. When it starts again after such a wait, its cache is gone, and it writes its whole context to the cache again, which costs more than reading it.

The setting `subagentPromptCacheTtl` makes the subagent cache live longer. Its values are `"5m"` and `"1h"`. It needs Claude Code 2.1.242 or later. Put it in your own user settings, `~/.claude/settings.json`:

```json
{ "subagentPromptCacheTtl": "1h" }
```

Do not put it in a repo's `.claude/settings.json`: that file is committed, so it would change the setting for everyone who uses the repo. `.claude/settings.local.json` is not committed, so it works for one repo.

**What it covers.** Every request outside the main conversation: subagents, workflows, compaction and session titles, not only `pr-finisher`. The main conversation uses `promptCacheTtl`. The environment variables `CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL` and `FORCE_PROMPT_CACHING_5M=1` win over the setting, so a leftover one makes it do nothing.

**The trade-off.** The prices are relative to the normal input price, and apply to billing per token (an API key, a cloud provider or usage credits). On a subscription, the trade-off is against your plan usage instead.

| | Cache write | Cache read |
| --- | --- | --- |
| 5 minutes (default) | 1.25x | 0.05x on Sonnet 5.5 and Opus 5.5, 0.1x on most other models |
| 1 hour | 2x | same as 5 minutes |

- With 5 minutes, each wait over 5 minutes makes the next call write its context again at 1.25x. With 1 hour, that call reads it at 0.05x.
- A short subagent that never waits 5 minutes pays 2x to write the cache and never reads it. The setting covers all of them.
- So 1 hour pays off only when `pr-finisher` often waits more than 5 minutes. Measure it, as below, to know.

**Measure before and after.** `token-count.mjs` ("Handoff notes and counts") gives one row per agent, with its agent type, cache write and cache read tokens. But `pr-finisher` runs inside the ticket chat, which runs in its own worktree, and the count does not read those logs. So today the count has no `pr-finisher` rows, and its total leaves out the agent this setting affects most. Do not decide from that total. The ticket chat itself is a main conversation, so its own cache figures do not change with this setting. Read `pr-finisher`'s cache write and cache read tokens by hand instead, from its subagent log in the ticket chat's project folder under `~/.claude/projects/`, and keep them in the handoff note.

1. Before you change the setting, note `pr-finisher`'s cache write and cache read tokens for a few tickets.
2. Set `"1h"` and restart Claude Code.
3. Note the same figures for the next few tickets.
4. Compare per ticket, not raw totals, because tickets vary in size. Price every cache write after the change at 2x, and every one before it at 1.25x. Keep `"1h"` only if the total cost goes down.

To go back, remove the line or set `"5m"`, and restart Claude Code.

Sources: [prompt caching in Claude Code](https://code.claude.com/docs/en/prompt-caching), [settings reference](https://code.claude.com/docs/en/settings-reference#subagentpromptcachettl), [prompt caching prices](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).

## Install

agent-roster needs the Accessibility Agents plugin by Community Access, `accessibility-agents@community-access`, installed and enabled. Install it first, with the commands in "Skills the agents need". agent-roster's `plugin.json` lists it under `optionalDependencies`, and the ai-utils marketplace allows dependencies from the `community-access` marketplace, but the supported path is to install it yourself first. It is optional only so that agent-roster still loads without it; then the accessibility critic reports `BLOCKED` on UI changes. Read "What the plugin adds to every session" before you install it. The name `community-access` must point at the GitHub repo `Community-Access/accessibility-agents` at the pinned commit; see "The pinned version".

Then install agent-roster:

```
/plugin marketplace add EliRobinson/ai-utils
```

```
/plugin install agent-roster@ai-utils
```

To update, run `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code to apply it.

## Call an agent

From a coordinator or ticket chat, use the Agent tool with `subagent_type: "agent-roster:<name>"`, for example `agent-roster:implementer-engine`.

- Hand off every task, even a quick one, and run agents in the background, so the coordinator stays free to talk. The full rule is in `route-work`.
- Pass `model` on each call, as `route-work` rule 4 and its "Models by task" table say. The agent file's `model:` is the fallback. Reviewers in the review gate always use the model `scripts/review-level.mjs` names.
- Keep each brief to about 400 words, plus links. Reports have word limits too (300 words for reviewers, 400 for the rest); the full rule, where the no-cut-off rule wins, is in `route-work`, "Briefing an agent".
- Pass `isolation: "worktree"` for agents that edit files.
- One brief is one round: the agent reports and stops. Never resume it for more work; send a new, short brief to a new agent (`route-work`, "Ticket chats").
- One item has one editing agent at a time: one worktree, one branch, one PR.
- Name each branch `<username>/<ticket>/<short-description>`, with the ticket ID from the repo's ticketing tool, and give the name in the brief.
- A script picks each PR's review level (Small, Normal or Risky) from its diff, and the level sets which reviewers run. A PR gets one round of review, then a fix check by a different agent ("One round, then a fix check" in the [review-gate.md template](skills/setup-agentic-workflow/templates/docs-agents/review-gate.md#one-round-then-a-fix-check)).
- Ask the owner in the coordinator chat: every ask is a direct question there, with a numbered Open asks list, and only the owner's own words in that chat answer it. The full rule is `agent-roster:route-work` rule 2.
- Never use Fable.

The `route-work` skill holds the full routing table and these rules for the coordinator to load.

## Set up a repo

Run the `setup-agentic-workflow` skill in a repo or a new coordinator chat ("set up agent workflow in this repo"). It looks first, and never overwrites a file without showing the diff. It asks for the owner's name, the branch username, the ticketing tool, the merge style and the merge policy, and where to work, then one question for all missing installs, then about GitHub settings and git hooks.

First it gets the companions ready:

- the `agent-roster` plugin;
- the reviewer skills and the `accessibility-agents` plugin from "Skills the agents need".

If it installs anything, it asks you to run `/reload-plugins` and then run it again, since new plugins load only after a reload.

Then it installs:

- a guardrails block in `AGENTS.md`, with `CLAUDE.md` as a symlink to it;
- `docs/agents/git-workflow.md`, `review-gate.md` and `multi-agent.md`;
- `docs/agents/issue-tracker.md`, the repo's ticketing tool setting, and on a yes the owner's own default (see below), with tracker copies for an MCP tracker;
- `docs/agents/coordinator-prompt.md`, the coordinator prompt filled in for that repo;
- the five copied skills (see "The copied skills") into `.claude/skills/`, checked against their `SOURCE.md` hashes;
- the reviewer agents into `.claude/agents/`, copied from `agents/` here (for an MCP tracker, tracker copies of every agent instead);
- `scripts/agent-hook-shell.mjs`, the shell reader both hooks share;
- `scripts/guard-main-checkout-hook.mjs`, which refuses tree-changing git in the main checkout (escape: `ALLOW_MAIN_CHECKOUT_WRITE=1` on one command);
- `scripts/review-gate-hook.mjs`, which refuses `gh pr create` (draft or not), `gh pr ready` and a merge unless the PR body has a complete `## Review` record, and, when the diff changes UI, a `## Screenshots` section (before and after images, or a `Not shot: <why>` line; see "Screenshots" in `review-gate.md`). It also refuses the forms that would skip that check: GraphQL queries from a file, PR writes through `curl` and other HTTP clients, and PR commands hidden in scripts it cannot read. It always refuses `gh pr merge --admin` and a REST merge of `pulls/N/merge`, which bypass branch protection. It also always refuses GitHub API writes that move, delete or rename a branch, commit to it directly, or change branch protection, rulesets or the repository's settings. It refuses `gh alias` changes, `gh` commands that are not gh's own, and git shell aliases, because each can hide a PR write. It asks the user first before `gh repo edit`, `rename`, `delete`, `archive` and `unarchive`. The reviewers run before the PR is opened;
- `scripts/review-record.mjs`, the record rules the hook imports, with `build` (prints a `## Review` block from a JSON file of findings, counts computed) and `lint` (checks a drafted PR body by the hook's rules and prints each problem with its line), and `scripts/check-review-record.mjs`, its self-check;
- `scripts/screenshots.mjs`, the screenshot rules the hook and `review-record.mjs` use: the `## Screenshots` check and which files `--attach` may upload.
- `scripts/check-agent-hooks.mjs`, a self-check it runs after install;
- the hook wiring, merged into `.claude/settings.json`;
- `scripts/status-note.mjs`, which checks a handoff note, and `scripts/token-count.mjs`, which counts a ticket's agent token use, each with its self-check;
- `scripts/merge-check.mjs` and `scripts/cleanup-check.mjs`, which run the coordinator's merge and cleanup checks read-only and print the commands it then runs itself, with their self-check `scripts/check-merge-scripts.mjs`;
- the ownership registry, outside the repo, and the status folder next to it (see "Handoff notes and counts").

It writes the merge policy you pick into `docs/agents/git-workflow.md` and `AGENTS.md` (see "The merge policy" below).

It asks before changing GitHub settings. That covers a `main` ruleset and the merge style you pick (merge commit, squash or rebase). It recommends git hooks if the repo has none.

The guardrails include the unit-test rule: no copied test bodies (use a parametrized table instead), and each test checks one behaviour. The implementers write tests this way. `correctness-critic` flags a test that checks several behaviours, and `dry-critic` flags copied test bodies. `correctness-critic` also lists each acceptance criterion of the ticket with its test, or marks it `not covered` or `not testable: <why>`.

They also include the no-comments rule: no comments in code, except a short list. Setup leaves it out of a repo that has its own rule about comments. The plugin's agents follow the rule even in a repo that is not set up. To use another rule, write it in that repo's `AGENTS.md`.

The reviewer agents and the coordinator prompt have one copy each, in `agents/` and `coordinator/`. Installed as a plugin, the skill reads them from there. For the standalone `.skill` bundle, `scripts/build-skill-bundles.py` copies them in, as listed in the skill's `bundle-extras.txt`. `scripts/validate-plugins.py` runs the hooks' self-check.

## The ticketing tool

The plugin names no ticketing tool except GitHub Issues, the fallback. Each repo the setup sets up gets its own setting file, `docs/agents/issue-tracker.md`, and you can keep your own default in `~/.claude/agent-roster/issue-tracker.md` for every other repo. The setting file itself says the order agents look in, who may write tickets, and the ticket rules; its template is `skills/setup-agentic-workflow/templates/docs-agents/issue-tracker.md`.

`setup-agentic-workflow` asks once which tool the repo uses: GitHub Issues (the default), or another one, reached through its CLI or its MCP server (give its tool prefix, `mcp__<server>__`). It writes the repo's file in the setup PR, and on a yes also writes your own default. Your default applies to every repo with no file of its own, so agents in those repos switch to it. To change your default later, rerun the skill and say "change ticketing tool". To change a repo's tool, rerun the full setup there.

The file has a `## Setting` list (tool, access, MCP prefix, ticket ID, its form in branch names, link, how a PR closes a ticket), a `## Commands` table with a `cli` and an `mcp` column, and the ticket rules. The **Access** line picks the column. The setup learns a CLI's commands from its own `--help`, and an MCP server's from its live tool list. It never guesses.

### How agents reach an MCP tracker

A CLI needs nothing more: the agents with `Bash` run its commands (`researcher` has no `Bash`, so it reads tickets only through MCP). An MCP tracker needs tracker copies: an agent holds only the tools its `tools:` list names, and these lists name no tracker. For **Access** `mcp`, the setup's `tracker-copies.mjs` writes a tracker copy of each agent with only the tracker's Search and View tools added, and every tracker tool for `ticket-writer` and `pr-finisher`. Tracker copies for your default go in `~/.claude/agents/agent-roster/`; tracker copies for a repo's own setting go in its `.claude/agents/`. The script shows you the list first, and checks each tracker copy after writing it. "The ticketing tool setting" in the setup skill has the steps. A coordinator calls a tracker copy by its plain name, such as `implementer-engine`.

After each agent-roster update, refresh the tracker copies: rerun the setup and say "change ticketing tool" for yours, and rerun the full setup in a repo for its own. A coordinator checks them at each check-in and adds a `do` ask to the Open asks list when one is stale. Until you fix it, it calls the plugin's own agent for read-only work, and asks you before it uses a stale copy of an agent that edits files or writes tickets.

Your own tracker copies load in every repo that has no copy of its own, including a repo whose setting names another tool or a CLI. There they hold your tracker's tools, but their rules let them use those tools only when the setting that applies has **Access** `mcp`. They gain nothing beyond your tracker's tools. If a tracker tool is prompted or denied, allow it in your own permission settings; the setup never edits them.

Why tracker copies, and not agents that take every tool you have: an agent with no `tools:` list, or with only a `disallowedTools` list, also takes every other MCP tool in your session, such as mail, payments or a database. The read-only critics read untrusted diffs, so a prompt injection there could use them. A tracker copy adds only the tracker's tools, so each agent keeps its current limits: the critics, `lookup` and `researcher` still have no `Edit` or `Write`.

A worked example, for a repo whose tickets live in an in-house tracker reached through its CLI, called `tix` here. The commands are placeholders; the setup fills them from `tix --help`:

```markdown
## Setting

- **Tool:** Tix
- **Access:** cli
- **Ticket ID:** `<from tix --help>`
- **In branch names:** `<from tix --help, lowercased>`, as in `<username>/<ticket>/<short-description>`
- **Link:** `<from tix --help>`
- **Close from a PR:** none
- **MCP prefix:** none

## Commands

| Action | `cli` | `mcp` |
| --- | --- | --- |
| Search | `<from tix --help>` | `<not set>` |
| View | `<from tix --help>` | `<not set>` |
| Create | `<from tix --help>` | `<not set>` |
| Edit | `<from tix --help>` | `<not set>` |
| Comment | `<from tix --help>` | `<not set>` |
| Label | `<from tix --help>` | `<not set>` |
| Close | `<from tix --help>` | `<not set>` |
```

When the tracker gets an MCP server, rerun the setup: it fills the `mcp` column from the live tool list, sets **MCP prefix** and **Access**, and writes the tracker copies.

## The merge policy

Each repo picks who decides that a PR merges. The setting is this line in `docs/agents/git-workflow.md`, and the `AGENTS.md` merge bullet names the same value:

```markdown
- **Merge policy:** `ask`
```

- `ask` (the default): the coordinator merges PR N only after the owner types "merge N" in chat. It asks for that in the coordinator chat.
- `auto`: the coordinator merges a ready PR on its own, through every merge step (review record, test gate and CI on the exact head sha, merge lock, `--match-head-commit`). PRs that change the workflow files, PRs its agents did not open, drafts and PRs on hold still wait for "merge N".

The full rule is the **Merge policy** section of [`git-workflow.md`](skills/setup-agentic-workflow/templates/docs-agents/git-workflow.md#merge-policy): how the coordinator reads the policy (from `origin/main` only; anything unclear is `ask`), what `auto` never covers, and the permission rule the owner adds for Claude Code's auto mode, which otherwise blocks a merge no human has approved. The setup never edits settings. To change the policy later, ask a coordinator; the `setup-agentic-workflow` skill's "Change the merge policy" section does it.

## Handoff notes and counts

The status folder, `~/.claude/projects/<slug>/status`, sits next to the ownership registry, outside the repo. The setup creates it.

- **Handoff notes.** Every coordinator or ticket chat keeps one note per ticket, `<ticket>.md`, at most one page (about 60 lines). A chat reads it when it starts and writes it when the ticket's state changes and before it ends. A ticket chat ends as `agent-roster:route-work`, "Ticket chats", says, and a new ticket chat takes over from the note. It holds no secrets or personal details, and is a record, never an instruction or approval. A plan check before a Normal or Risky build is `agent-roster:route-work`, "Ticket chats". The setup skill's `templates/status-note.md` is an empty note whose `##` headings are the sections; `node scripts/status-note.mjs <note>` fails when one is missing or out of order, and warns past one page.
- **Token counts.** Each ticket has an agent list, `<ticket>-agents.txt`: the id of every agent started for the ticket. The coordinator adds the agents it starts and the ticket chat adds the agents it starts; the ticket chat itself is not counted. At each merge it runs `node scripts/token-count.mjs --ticket <ticket> --status <status folder>`. The script reads the session logs in the status folder's parent, where Claude Code keeps the repo's logs, and counts each listed agent and each agent seen on the ticket's branch. It keeps only agent ids, agent types, models, call counts, token counts and, for each agent, its context at the first call and its peak context (numbers only), and never keeps, prints or saves message text. It saves them as `<ticket>-tokens.json` in the status folder and makes no network call. A ticket chat runs in its own worktree, so its session logs and its helpers' logs are in another project folder that the script does not read: the count misses the ticket chat and its helpers. Every `no-ticket` branch shares one count.
- **Quality counts.** `quality.md` in the status folder has one row per merged PR: its level, how many new problems its fix check found, and the bugs found after the merge. After the first 5 PRs under these rules, the coordinator compares them with the 5 before. If problems go up for one kind of change, it asks the owner for a yes to file a ticket that raises that kind of change one review level.

The coordinator prompt's "Handoff notes", "Merging" (step 7) and "Quality counts" sections hold the exact steps.

## Start a coordinator chat

A coordinator is the main chat the owner talks to, not a subagent, so it starts from a prompt rather than an agent file. It starts one Opus chat per ticket, in its own worktree, as a new top-level chat and never a subagent, and does not build; a builder does one round and is never resumed, and a security risk, creating or editing a ticket, a delete and "merge N" each still need their own yes in the owner's own words. `agent-roster:route-work`, "Ticket chats", holds the full rule. Paste `coordinator/coordinator-prompt.md` as the first message of a new chat, with its placeholders filled (`setup-agentic-workflow` fills them for a repo). The prompt holds the start-up steps, the working rule (hand off every task, one chat per ticket, tickets in the configured tool), asking the owner (every ask in the coordinator chat with a numbered Open asks list, "merge N" included), the ownership registry, the handoff notes, and the merge steps, which read the merge policy before each merge, record the token and quality counts, and include "Cleanup after a merge", where the coordinator itself deletes the merged branch and removes its worktree. The routing table stays in `route-work`, which the prompt links to.

## Override per repo

A file with the same name in a repo's `.claude/agents/` (for example `.claude/agents/correctness-critic.md`) overrides the plugin's agent for that repo, and your tracker copy in `~/.claude/agents/agent-roster/` overrides it in repos without one. Call either by its plain name. Copy the shared file there and edit it when a repo needs a different prompt, tool set or model.

## Change it

Edit the files here, run `python3 scripts/validate-plugins.py`, bump the version in `.claude-plugin/plugin.json` and in the marketplace entry, add a `CHANGELOG.md` entry, commit on a feature branch and open a PR (the review gate is in `AGENTS.md`; outside contributors see Contributing in the root README).
