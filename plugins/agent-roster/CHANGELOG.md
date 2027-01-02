# Changelog

1.8.0 is the first version published in this public repo. Earlier entries are kept for reference.

## 1.41.0

Agents write no comments in code, with a short list of exceptions. The plugin's own agents carry the rule, so it applies as soon as the plugin is updated.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It adds the "NO COMMENTS IN CODE" section to `AGENTS.md` and refreshes `.claude/agents/correctness-critic.md`, `docs/agents/review-gate.md` and the `SOURCE.md` of two copied skills in `.claude/skills/` (`documentation-and-adrs` and `source-driven-development`). A repo with its own rule about comments keeps its own rule. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool".

**Changes:**

- **Agents.** The five agents that edit files carry the rule word for word, and `scripts/validate-plugins.py` checks it. `mechanical-editor` leaves existing comments alone, because it changes only what its task names. `correctness-critic` flags a comment the diff adds against the rule.
- **Guardrails.** `templates/agents-guardrails.md` and this repo's `AGENTS.md` carry the same section. It lists the comments an agent may write, and what to do with comments already in the code. They are not removed in bulk.
- **Copied skills.** `documentation-and-adrs` and `source-driven-development` tell agents to write some comments this rule does not allow. The rule wins, as the guardrails say. Each `SOURCE.md` now lists this under "Known conflicts".

## 1.40.0

Five skills from Addy Osmani's `agent-skills` pack (MIT) are copied into agent-roster, byte for byte, at one pinned commit. No agent, hook or command names them yet; a later ticket (#140) wires them in. Claude can still load one on its own from its description, so read the "Known conflicts" in each `SOURCE.md`.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It adds the five skill folders under `.claude/skills/`.

**Changes:**

- **Skills.** `security-and-hardening`, `source-driven-development`, `planning-and-task-breakdown`, `spec-driven-development` and `documentation-and-adrs`, each with the `references/` files it links to, a `LICENSE` and a `SOURCE.md`. The pack had 26 skills at the pinned commit; these are five of them. Their hooks, commands and personas are not copied. The upstream folders for these five had no hook or script.
- **Checks.** `scripts/validate-plugins.py` checks each copy against the SHA-256 values in its `SOURCE.md`, and fails when a file differs from its hash, when `LICENSE`, `SOURCE.md` or the pinned commit is missing, or when a file is not listed in `SOURCE.md`. It also fails on a link, an executable file, a hash listed twice or a file that is not Markdown or `LICENSE`, and on a `bundle-extras.txt` line that is missing or extra. Names in a bundle destination, and names at any depth in the setup skill folder, may use only letters, digits, `_`, `.` and `-`, may not end in a dot, and may not be a Windows reserved name such as `NUL` or `nul.txt`; `scripts/build-skill-bundles.py` refuses any other name too, in a destination or in a skill's own files. It also refuses a destination that matches one of the skill's own files ignoring case. A test table in `scripts/test_copied_skills.py` covers each case.
- **Setup.** `setup-agentic-workflow` installs the copies in `.claude/skills/<name>/`, checks each file against its `SOURCE.md` hash, and wires nothing. The standalone bundle carries them through `bundle-extras.txt`.

## 1.39.1

The hook refuses `--attach` of a symlink, a missing file or a directory, and of any `gh` that shares its line with another command (#132).

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `scripts/screenshots.mjs`, `scripts/review-gate-hook.mjs`, `scripts/agent-hook-shell.mjs`, `scripts/check-agent-hooks.mjs` and `docs/agents/review-gate.md`.

**Changes:**

- **Hook.** `--attach` read only file names, so a symlink named `x.png` that pointed at a secret got through. The hook now checks the file when it runs: it must exist and be a plain file. It refuses a symlink, a path that does not exist yet, a directory, a path that starts with `~`, a value with more than one `#`, and a relative path on a line that names `cd`, `pushd` or `popd` or when the folder is unknown, and `--attach` under `env -C`, `env -S` or `sudo -D`, and `--attach` when an unknown wrapper (`doas`, `sh -c`, a variable) may hide `gh`. It also refuses `xargs` before a `gh` that takes `--attach`, and an unquoted variable or `$(...)` where `--attach` could be built. The hook is a guard, not a wall. `agent-hook-shell.mjs` now knows the long value options of `sudo` (`--chdir` among them). It also refuses `--attach` when `gh` shares its line with another command, because `ln -sf secret a.png && gh ... --attach a.png` swaps the file after the hook looked. Each refusal says what to do next. It checks the file itself, not the folders on its path, and not hard links.
- **Tests.** `check-agent-hooks.mjs` makes real symlinks in its temp folder and checks that each refusal gives its own reason, on `gh pr create`, `gh pr edit`, `gh pr comment` and `gh issue comment`. A machine that cannot make symlinks (Windows without developer mode) cannot run this self-check.

## 1.39.0

The screenshot rules move into their own small file, `scripts/screenshots.mjs`. No behaviour changes: the hook and the record linter refuse and allow the same things as in 1.38.0. `review-gate-hook.mjs` and `review-record.mjs` are shorter.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It adds `scripts/screenshots.mjs` and refreshes `scripts/review-gate-hook.mjs`, `scripts/review-record.mjs` and `scripts/check-agent-hooks.mjs`. Copy all of them together: the hook, `review-record.mjs` and `merge-check.mjs` need `screenshots.mjs` next to them, and the hook refuses every PR operation without it.

**Changes:**

- **Module.** `screenshots.mjs` holds the screenshot code: `screenshotProblems` and `attachProblem` (the hook's `attachRefusal` wraps it) and their helpers. It imports nothing: the body helpers are passed in.
- **Hook.** The hook loads `screenshots.mjs` with its other modules inside a try, so a missing file refuses the call.
- **Setup skill.** It copies sixteen script files, `screenshots.mjs` among them. `validate-plugins.py` checks this repo's link to it.
- **Tests.** `check-agent-hooks.mjs` has a case for a hook folder without `screenshots.mjs`. All other cases are unchanged.

## 1.38.0

A PR that changes the front end must show before and after screenshots (#129).

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `scripts/review-gate-hook.mjs`, `scripts/review-record.mjs`, `scripts/review-level.mjs`, `scripts/check-agent-hooks.mjs`, `scripts/check-review-level.mjs`, `docs/agents/review-gate.md` and `AGENTS.md`.
3. Update `gh` to 2.99.0 or later. Run `gh pr create --help`: it must list `--attach`.
4. Open PRs that change UI need a `## Screenshots` section before they can be marked ready or merged. Edit the body with `gh pr edit <N> --body-file <file>`, upload each image with `gh pr edit <N> --attach <file>`, or write `Not shot: <why>`.

**Changes:**

- **Rule.** `review-gate.md` has a "Screenshots" section: when a change is front end, what to show, how to take them, what to write when a page cannot be shot, that images hold no secrets or personal data, and that in a public repo the owner says yes before an upload.
- **Hook.** `gh pr create`, `gh pr ready` and a merge are refused when the diff changes UI and the body has no valid `## Screenshots` section. `gh pr ready` and a merge also need every image to be an uploaded `https` link. The hook treats `--attach` as a flag that takes a value, so the image path is not read as a PR argument. It refuses `--attach` of anything but a `.png`, `.jpg`, `.jpeg`, `.gif` or `.webp` file whose name does not start with a dot, on `gh pr` commands and on `gh` commands that upload to tickets.
- **Level script.** `levelOf` returns `screenshotPaths` (the UI files that need screenshots); `--explain` prints a `screenshots:` line. A test file or a file under `docs/` does not count.
- **Agents.** `implementer-ui` shoots Before and After and reports the files. `pr-finisher` writes the section and uploads with `gh pr create --attach`.
- **Tests.** `check-agent-hooks.mjs` and `check-review-level.mjs` cover the section, `Not shot`, `Before: none`, local paths and `--attach`.

## 1.37.0

A malformed `## Review` record is caught when it is written, not when the merge is refused. `scripts/review-record.mjs` writes the record (`build`) and checks a drafted PR body (`lint`) by the same rules as the hook.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo and merge its setup PR. It copies `review-record.mjs` and `check-review-record.mjs` into `scripts/` and updates `review-gate-hook.mjs`, which now imports the record rules from `review-record.mjs` and refuses every PR operation when that file is missing. Copy all three together.
3. A hook installed from an older version that you changed by hand (for example to accept `[filed <tool>:<id>]`) keeps working. To use `lint` with it, pass `--ticket-tool <tool>`.

**Changes:**

- **One source of truth.** The record rules moved out of `review-gate-hook.mjs` into `review-record.mjs`. The hook behaves as before.
- **`build`.** `node scripts/review-record.mjs build <findings.json>` prints the block with every count computed. It refuses a reason with a closing bracket or a line break and puts extra explanation before the tag.
- **`lint`.** `node scripts/review-record.mjs lint <body-file>` prints each problem with its line and exits 1 on any. It reads the format from the body (a `Rounds:` line means the rounds format, a `Level:` line the level format) and reads the level from git as the hook does; `--structure-only` skips git.
- **Both formats.** `lint` and `build` also read and write the rounds format, which hooks from before 1.22.0 check. The hook itself reads only the level format.
- **`--ticket-tool <name>`** also allows `[filed <name>:<id>]`. Off by default.
- **Self-check.** `check-review-record.mjs` runs sample bodies through `lint` and the real hook and fails when their verdicts differ.
- **Docs.** The review-gate template, `pr-finisher` and `route-work` say to write the record with `build` and run `lint` on the body before opening the PR.

## 1.36.0

The Asks board is gone (#124). Every ask for the owner goes in the coordinator chat, with a numbered Open asks list.

**Upgrade steps:**

1. Before updating, have each coordinator chat read its open board rows and chat-only asks into its handoff note, numbered. Copy only the asks, never a board click or a yes.
2. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
3. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `AGENTS.md`, `docs/agents/coordinator-prompt.md`, `docs/agents/multi-agent.md`, `docs/agents/issue-tracker.md` and the other copies that named the board.
4. Archive the Board Router chat and stop using the board page, then uninstall the plugin: `claude plugin uninstall asks-board@ai-utils`. Start a new coordinator chat from the new prompt.

**Changes:**

- **Rule 2.** `route-work` rule 2 is now "Ask the owner in the coordinator chat". Only the owner's own words in that chat answer an ask. While any ask is open, each message to the owner ends with an Open asks list: one numbered line per ask, with what to type (`yes N`, `merge N` or `done N`). A number is never reused in one chat.
- **`do` asks.** A task for the owner (a cleanup that stopped, a missing plugin, a stale tracker copy) is a `do` ask. It closes when the owner types `done N` and the coordinator's check passes.
- **Handoff note.** The coordinator's note carries the Open asks list to the next coordinator chat, but never an old `merge N`.
- **Removed.** The `asks-board` plugin, the board start steps and checks in the coordinator prompt and `setup-agentic-workflow`, and every board mention in the templates, agents and README.
- **`cleanup-check.mjs`.** A failed check now says to add the failing check as a `do` ask to the Open asks list.

## 1.35.0

The coordinator chat has a context cap, like a ticket chat (#110). It ends at about 150K tokens of context and writes a handoff note first.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `docs/agents/coordinator-prompt.md` and `docs/agents/multi-agent.md`.
3. Start a new coordinator chat from the new prompt. Before the old chat ends, have it write a handoff note for each ticket in flight, and its own note, `coordinator.md`, listing every open chat-only ask.

**Changes:**

- **Context cap.** The coordinator checks its context use with `/context` at each check-in. Before it passes about 150K tokens, it writes every ticket's note and its own note, `<status>/coordinator.md`, from the same template, then tells the owner to start a new coordinator chat and archive the old one. The new chat reads that note when it starts.
- **Open chat-only asks.** The coordinator's note lists every open chat-only ask, with what the owner types. A PR waiting on a merge is listed as waiting, never as approved.
- **No carried-over merge.** An old "merge N" never carries over. A "merge N" covers only the chat it was typed in, and the owner types it again in the new chat.
- **Docs.** `route-work` ("Ticket chats") and the multi-agent template say the same.
- **Validator.** `COORDINATOR_CAP_RULE_TERMS` and `check_coordinator_cap_rule()` fail when the rule is removed from the coordinator prompt, `route-work` or the multi-agent template, or from this repo's filled copies. `scripts/test_coordinator_cap.py` tests it.

## 1.34.0

The review-gate hook needs Opus only on the fix check that covers a merge that is not clean (#120). A first fix check on Sonnet, then a second on Opus that covers the merge, now passes.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun the `setup-agentic-workflow` skill in each repo that uses the review gate, so its copy of `review-gate-hook.mjs`, `review-level.mjs` and `docs/agents/review-gate.md` is refreshed. Until then the old hook needs Opus on every fix check line when the record has a `Merges reviewed:` line.

**Changes:**

- **Record format.** The fix check line that covered a merge that is not clean ends with `, covers <sha>` (more merges: `, covers <sha>, <sha>`), such as `Fix check: correctness-critic, Opus, 0 findings, covers d42dc5c`. Each sha it covers must be on the `Merges reviewed:` line.
- **Hook.** `review-gate-hook.mjs` needs Opus on a line that says `covers`. When the `covers` lines name every sha on the `Merges reviewed:` line, other fix check lines keep the level's model. Otherwise, as with no `covers` line, every fix check line still needs Opus, so older records are checked as before. A `not needed:` fix check line covers nothing. A `Merges reviewed:` line that names no sha, or a second `Merges reviewed:` line, is refused. A refusal for the model now quotes the fix check line, and says how to add `covers`.
- **Merge check.** `merge-check.mjs` reads the `Merges reviewed:` line with the hook's own parser, so both read it only from the `## Review` section.
- **Docs.** `review-gate.md`, `review-level.mjs --explain` and `pr-finisher` say the same.
- **Tests.** `check-agent-hooks.mjs` has cases for a Sonnet fix check then an Opus one covering the merge (passes), a Sonnet fix check covering the merge (refused), a fix check covering one of two merges (refused), a `not needed:` line that says `covers` (refused), and the `covers` and `Merges reviewed:` formats. `check-merge-scripts.mjs` has cases for a `Merges reviewed:` line outside the `## Review` section.

## 1.33.0

Low effort for the cheap agents (#111). Thinking is billed as output, so `lookup`, `ticket-writer` and `mechanical-editor` now think less.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. If you keep your own tracker copies of the agents (an MCP ticketing tool), tell the setup skill "change ticketing tool", so they get `effort: low` too. Repos with no agent copies need nothing more.
3. Leave the `CLAUDE_CODE_EFFORT_LEVEL` environment variable unset. A value overrides the agent files, and `low` would lower the reviewers and `pr-finisher` too.

**Changes:**

- **Effort.** `lookup`, `ticket-writer` and `mechanical-editor` set `effort: low` in their frontmatter. The Claude Code subagent docs (https://code.claude.com/docs/en/sub-agents, "Frontmatter reference") list `effort` as a frontmatter field (`low`, `medium`, `high`, `xhigh`, `max`) and do not exclude it for plugin agents. `lookup` runs on Haiku, which supports `low`. An `effort` passed on the Agent call overrides the file. `CLAUDE_CODE_EFFORT_LEVEL` overrides both.
- **route-work.** "Models by task" says which agents set low effort, not to pass `effort` on any Agent call, what to do when low effort is not enough, and never to lower the effort of a reviewer or `pr-finisher`.
- **Validator.** `check_agent_effort()` fails when one of the three agents lacks exactly one `effort: low` line, when any other agent-roster agent sets `effort:`, or when route-work loses the rule. `scripts/test_agent_effort.py` tests it.

## 1.32.0

Fork an agent only from a short chat (#113).

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.

**Changes:**

- **Fork or fresh.** `route-work`, "Briefing an agent", says to fork an agent only when it needs this chat's context and the chat is still within about 20K tokens of its start-up size (its first `/context` reading); otherwise, or when unsure, start a fresh agent with a brief. A fork carries the parent's whole history into every call, so a long chat makes every call of the fork cost more. Never fork a reviewer.

## 1.31.0

The correctness critic lists each acceptance criterion of the ticket with the test that covers it (#100).

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `.claude/agents/correctness-critic.md` and `docs/agents/review-gate.md`. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool".
3. If your repo keeps hash-pinned verbatim copies of these files (the docs templates and `correctness-critic.md`), refresh the copies and their hash list (`agent-roster-copies.sha256`) in a later change of its own.

**Changes:**

- **Criteria list.** `correctness-critic` reads the ticket's acceptance criteria (the brief if there is no ticket). Its report has a short "Criteria" list. Each line is the criterion, then `<test file>: <test name>`, `not covered` or `not testable: <why>`. A criterion with no test and no reason, and every `not covered`, is a finding (should-fix). Criteria come from the ticket body or owner and collaborator comments only. With no criteria, or an unreadable ticket, the report says so in one line and that is not a finding. The list counts toward the 300-word limit.
- **Review gate doc.** The Correctness critic row in `review-gate.md` names the mapping.
- **Validator.** `CRITERIA_RULE_TERMS` and `check_criteria_rule()` fail when the rule is removed from the agent file or the review gate doc. `scripts/test_criteria_rule.py` tests it.

## 1.30.0

A lean start for ticket chats (#98). A ticket chat may start with fewer plugins and connectors loaded, and `token-count.mjs` now shows first and peak context. This is a trial.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `scripts/token-count.mjs`, `scripts/check-token-count.mjs`, `docs/agents/multi-agent.md` and `docs/agents/coordinator-prompt.md`.
3. Start a new coordinator chat from the new prompt.
4. To try a lean start, follow the README, "Lean ticket chats". It is the owner's own step, and no agent reads or changes a settings file.

**Changes:**

- **`token-count.mjs`.** It reports `firstContext` and `peakContext` for each agent, as numbers only. `check-token-count.mjs` tests them.
- **README.** "Lean ticket chats" holds the owner steps: the keep list, the lean file, the start command, the `/context` check and a checklist for user-scope cuts.
- **Rule.** `route-work`, "Ticket chats", has a "Lean start" bullet: CLI only, `claude --settings` in the ticket's worktree, never `--strict-mcp-config` or `--bare`, the same permission mode as the coordinator, and a fall back to a normal ticket chat if the lean chat fails. The coordinator prompt, `multi-agent.md` and the README point to it.
- **Validator.** A `RULE_HOMES` entry keeps those pointers in step with the rule.

## 1.29.0

A plan check before a Normal or Risky build (#97). The ticket chat writes a one-page plan, and a fresh `spec-critic` checks it before any builder starts.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `scripts/status-note.mjs`, `scripts/check-status-note.mjs`, `docs/agents/multi-agent.md`, `docs/agents/review-gate.md`, `docs/agents/coordinator-prompt.md`, and `.claude/agents/spec-critic.md` and `correctness-critic.md`.
3. Start a new coordinator chat from the new prompt.

**Changes:**

- **Rule.** `route-work`, "Ticket chats", holds the full rule: when a plan is needed, who writes it, where it lives, its sections, who checks it, and that no builder starts while an open question is unanswered. Other files point to it.
- **Template and script.** The setup skill's `templates/plan-note.md` is an empty plan. `status-note.mjs` checks a file named `<ticket>-plan.md` against its sections (Open questions, Files to change, Approach, Risks); any other name is still a handoff note.
- **Agents.** The builders read the plan when the brief names one. The critics and `pr-finisher` treat an edit to a file not in the plan as a finding, not a block. `spec-critic` has a plan-check mode.

## 1.28.0

The Board Router comes back (#91). The coordinator checks the board when it starts and on each message, as the backup, and a ping from the router wakes it.

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils` and `claude plugin update asks-board@ai-utils` (to 2.1.0), then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `AGENTS.md`, `docs/agents/multi-agent.md` and `docs/agents/coordinator-prompt.md`, and adds a route for the repo's coordinator.
3. Start a new coordinator chat from the new prompt. It sets its `sessionId` on the route and adds a test ask.

**Changes:**

- **Rules for coordinators.** Only the Board Router watches the board for live pings. A coordinator never does, never messages the router back, and handles a ping as the `asks-board` skill's "If you are a project coordinator" section says. This is in the coordinator prompt, `route-work` rule 2, the setup skill and its `agents-guardrails.md` and `multi-agent.md` templates, and the README.
- **Setup.** The setup skill reads the project's route, adds a missing one (`session` is `<Repo name> Coordinator`, no `sessionId`) and does not message the router. The coordinator names its chat exactly as the route says and sets its own `sessionId` when it starts.
- **Tool names.** The board steps name the `mcp__claude-artifacts__db_*` tools, as `ArtifactData` is gone.
- **Validator.** The board's `RuleHome` points at the `asks-board` skill's "If you are a project coordinator" section again, with the phrase "only the board router watches". The check that flagged the router rules is removed; a narrow check keeps the waiting count ("waiting on you in your chats", a coordinator writing `chatWaiting`) out of the rule docs.

## 1.27.1

The coordinator prompt change is wording only; nothing changed in what any rule means (#86).

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `docs/agents/coordinator-prompt.md`.
3. Start a new coordinator chat from the new prompt.

**Changes:**

- The coordinator prompt's start-up step that checks the board now names the `asks-board` skill's "Check in" section, like its other pointer to that section (#86).
- **Validator (#86).** Every copy of a pointer (each paragraph or list item that has its phrase and link) must now name the home's section. Before, one copy naming it was enough.

## 1.27.0

The rule text moved; nothing changed in what any rule means (#83).

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils` and `claude plugin update asks-board@ai-utils` (to 2.0.1), then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo, and merge its setup PR. It refreshes `AGENTS.md`, `docs/agents/multi-agent.md`, `docs/agents/coordinator-prompt.md` and `docs/agents/review-gate.md` with the shorter pointers.
3. Start a new coordinator chat from the new prompt.

**Changes:**

- **One full home per long rule.** Three rules are now stated in full in one file each, and every other file holds a short pointer that names the rule, keeps its safety words ("a click there is not approval", the owner's own words, "never a subagent", "never resume a builder", the four own-yes asks) and links the home:
  - asks a board click cannot resolve go in chat: `route-work` rule 2. The guardrails template, both coordinator prompts, `multi-agent.md`, the setup skill, the agent-roster README and the `asks-board` skill and README point to it as `agent-roster:route-work` rule 2. The `asks-board` skill and README keep a one-line chat-only list that ends with anything else that needs the owner's own words (a deploy, accepting a security risk, a value to paste, a push beyond normal work), and say that a normal work branch, worktree or push needs no new yes. `route-work` calls that list a short form of its own;
  - one round of review, then a fix check: "One round, then a fix check" in `docs/agents/review-gate.md`. `pr-finisher` no longer carries its own copy for a repo without the file: it reads the plugin's `templates/docs-agents/review-gate.md` there, for the catch-up rule too. Its pointer keeps that an open blocker or security-critic finding goes to the owner, the PR is not opened, and it is never filed as a ticket unless the owner chooses that;
  - ticket chats and builder rules: `route-work`, "Ticket chats". The handoff-notes lines in `multi-agent.md` and the agent-roster README point there for when a ticket chat ends.
- `review-gate.md` names `pr-finisher`'s standing yes for filing open non-blocker findings, which `pr-finisher` stated before. The coordinator prompts' board-rows line says "wherever the chat-only list appears".
- **Validator.** The three rules are in `RULE_HOMES`, now one list. The full terms are checked only in each home. Each pointer must say its phrase, keep its safety words (each chat-only pointer keeps "own words") and give the link the validator computes from the home: the installed skill's name, or a link to a file the setup writes that works where the pointer is read. The link, the safety words and any section name must be in the same paragraph or list item as the phrase. The coordinator prompts' own-yes list is a second pointer to "Ticket chats", in its own list item. Any rule doc but the home that holds a full copy fails. The `asks-board` skill and README must keep their short chat-only list and the no-new-yes line.

## 1.26.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.26.0 to get the scripts, and merge its setup PR. It copies `merge-check.mjs`, `cleanup-check.mjs` and their self-check `check-merge-scripts.mjs` into `scripts/`, and refreshes `docs/agents/coordinator-prompt.md`.
3. Start a new coordinator chat from the new prompt, so it runs the scripts at each merge.

**Changes:**

- **Merge and cleanup check scripts** (#79, #60). `scripts/merge-check.mjs` runs the checks of "Merging" steps 1 to 3 (merge style and policy from `origin/main` only, PR open, mergeable and at the approved sha, the worktree at that sha, 0 commits behind `origin/main`, merge commits clean (two parents, the second on `origin/main`, an empty remerge diff) or reviewed, a `## Review` record, CI passed on the head) and prints the `gh pr merge ... --match-head-commit <sha>` command, with what is still manual: exit 0 is not permission to merge. `scripts/cleanup-check.mjs` runs C1 to C6 of "Cleanup after a merge" and prints D1 to D5, filled in, in order; `--resume D<n>` resumes a stopped cleanup. C4 lets through only the caches `node_modules`, `__pycache__`, `.pytest_cache`, `.mypy_cache` and `.ruff_cache`. Both print one line per check, exit nonzero on any failure, and are read-only apart from `git fetch`: they never merge, push, switch, delete or remove a worktree, and no command they print has `--force`, `-D`, `-f` or `--admin`. The coordinator runs the printed commands itself, so every permission rule and hook still sees them.
- **The coordinator prompt calls the scripts.** "Merging" and "Cleanup after a merge" run them, then list the commands the coordinator runs itself. Every stop rule stays.
- **Self-check.** `check-merge-scripts.mjs` builds a throwaway bare origin and clone in a temp folder, with a fake `gh`, and checks both scripts table-driven, one behaviour per case, including that the printed D commands leave no branch and no worktree and that no run changes a branch, worktree or file. `validate-plugins.py` runs it and checks the repo's links to the three scripts.

## 1.25.0

**Upgrade steps:**

1. Update both plugins together. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils` and `claude plugin update asks-board@ai-utils` (2.0.0), then restart Claude Code. Do the board steps in asks-board 2.0.0's CHANGELOG too: republish the page, stop the Board Router's watch and retire or reuse the router chat.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.25.0, and merge its setup PR. It refreshes `AGENTS.md`, `docs/agents/coordinator-prompt.md` and `docs/agents/multi-agent.md`. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool".
3. Start a new coordinator chat from the new prompt. The old prompt tells it to set a `sessionId` on its route and check a ping, which no longer exist.
4. If your repo keeps hash-pinned verbatim copies of these files (the docs templates), refresh the copies and their hash list in a later change of its own.

**Changes:**

- **No Board Router** (#77). A coordinator checks the Asks board only when it starts and each time the owner messages it, as the `asks-board` skill's "Check in" section says. No chat watches the board, and nothing pings a chat. To wake a closed chat, the owner opens it and says "check board". `route-work` rule 2, both coordinator prompts, the `AGENTS.md` guardrail template, both multi-agent docs, the setup skill and the README say so in place of the Board Router lines.
- **The coordinator prompt's start step is shorter.** It reads the board and acts on waiting answers; it no longer checks a route, sets a `sessionId` or tests a ping. Start step 2 runs a short board test (a test ask; the owner presses A and messages the chat) right after a new board is set up.
- **Setup writes no route.** It checks that no other chat's asks use the project slug instead of reading the `routes` row, and it no longer says "Do not message the Board Router".
- **The validator checks the new rule.** Its `RuleHome` for the board now points at the `asks-board` skill's "Check in" section, and every pointer, the repo's own copies included, must say how to wake a closed chat (`opens it and says "check board"`). A new check, `check_board_router_retired`, fails when a doc brings back the Board Router, pings, sweeps or `chatWaiting`. The tests are table-driven, one behaviour per test.

## 1.24.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.24.0, and merge its setup PR. It refreshes `docs/agents/coordinator-prompt.md`, `docs/agents/git-workflow.md` and `docs/agents/multi-agent.md`. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool", since the stop rule in every builder and `pr-finisher` changed.
3. Before the old coordinator chat ends, have it write a handoff note for each ticket in flight. Then start a new coordinator chat from the new prompt, and let it start one ticket chat per ticket from those notes.
4. If your repo keeps hash-pinned verbatim copies of these files (the builders, `pr-finisher` or the docs templates), refresh the copies and their hash list in a later change of its own.

**Changes:**

- **One Opus chat per ticket** (#75). The coordinator starts and tracks one Opus chat per ticket, in its own worktree, and does not build. The ticket chat plans, hands each task to a cheaper helper from "Models by task", and starts parallel agents only for parts that can really run at the same time. `route-work` has a new "Ticket chats" section that holds the rule; the coordinator prompt, the multi-agent template and the README point to it. The usual flow now goes through the ticket chat.
- **A ticket chat is a new top-level chat, never a subagent**, because a subagent cannot start agents. The coordinator starts it where its tools allow, else the owner opens a new chat from the ticket chat's start brief, which holds the ticket link, the branch, the worktree and the handoff note path. It reports to the coordinator, which tracks it by its registry row and handoff note, and asks the four own-yes asks through the coordinator. `route-work`'s "What you do yourself" is the coordinator's only; a ticket chat never merges.
- **One editor at a time.** Only parts that change no files (lookups, research, reviews) run at the same time; file edits happen one at a time on the ticket's one branch. Rule 1 and the `AGENTS.md` guardrail now say one editing agent at a time.
- **Counts and size.** The ticket chat checks its own context use at each check-in and writes its note before it passes about 150K. It adds the id of each agent it starts to the ticket's agent list; the ticket chat itself is not counted.
- **A ticket chat ends at merge, or when its context passes about 150K tokens**, after it writes its handoff note; a new ticket chat takes over from the note. Notes are also written when a ticket's state changes, not only before a chat ends.
- **One round per builder.** A builder (an implementer, `mechanical-editor`, `copy-writer` or `pr-finisher`) does one round, reports and stops. No file tells a chat to resume a builder or message it for more work: new work after a report is a new, short brief to a new agent. The stop rule's "Work on a fourth only if your coordinator sends a new approach" is replaced by that line, and its stale "two-round review cap" now says "the review round and its fix check". The multi-agent "Peers" bullet now means other running chats, not builders, and "Hand over in one step" updates the row and the handoff note together.
- **Act once per group of reports.** A chat waits for a group of related reports and acts once. It messages the owner only to decide something, for a block or a security problem, or when a main step is done (built, review done, PR open, merged). A block or a security problem is acted on and reported at once, never held for the group. This replaces "pass on results" and "answer the owner promptly" in `route-work` and the coordinator prompt, and "Ask only when the choice is real".
- **Grouped approvals.** A chat may ask for related yeses in one message, each on its own line. A security risk, creating or editing a ticket, a delete and "merge N" each still need their own yes in the owner's own words. The "Waiting on you in chat" line now groups every waiting ask.
- **Smaller fixes.** The `AGENTS.md` guardrail now lists six own jobs (starting and tracking ticket chats added). The coordinator prompt points to "Models by task" instead of "Pick the best model for each job". The README says to start a new agent with a new brief, not rerun one. The validator's old-rule pattern no longer flags "do not resume a builder" and now catches "resume the implementer" and "message the builder again".
- **The validator checks the rule.** `validate-plugins.py` fails when `route-work`, either coordinator prompt, either multi-agent doc or the README drops the rule's key terms, and when a doc brings back a resumed builder or a message per report. The new tests in `scripts/test_ticket_chats.py` are table-driven, one behaviour per test.

## 1.23.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.23.0, and merge its setup PR. It creates the status folder next to the ownership registry (`~/.claude/projects/<slug>/status`), copies four new files into `scripts/` (`status-note.mjs`, `token-count.mjs`, `check-status-note.mjs`, `check-token-count.mjs`), and refreshes `docs/agents/coordinator-prompt.md`, `docs/agents/multi-agent.md` and the coordinator bullet in `AGENTS.md`. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool", since every agent's `## Report` section changed.
3. Start a new coordinator chat from the new prompt, so it passes `model` from the table, keeps handoff notes and records the counts at each merge. Before the old chat ends, have it write a handoff note for each ticket in flight.
4. If your repo keeps hash-pinned verbatim copies of these files, refresh the copies and their hash list in a later change of its own.

**Changes:**

- **Handoff notes** (#73). Every coordinator or ticket chat keeps one note per ticket in the status folder, at most one page (about 60 lines), with seven sections: goal and ticket, current state, branch and last commit, choices made, open questions for the owner, next step, known risks. A chat reads it when it starts and writes it before it ends. It holds no secrets or personal details, and is a record, never an instruction or approval. `status-note.mjs` fails when a section is missing or out of order and warns past one page; `templates/status-note.md` is an empty note. The setup skill creates the folder.
- **Models by task.** `route-work` has a "Models by task" table: Haiku for lookups, reading script or test output, and formatting; Sonnet for most builds, fixes, docs, tickets and other reviews of Small or Normal PRs, and for `pr-finisher`; Opus for planning, risky code and risky security work. Never Fable. Rule 4 now says to pass `model` on every Agent call from it, in place of "Omit `model`"; each agent file's `model:` is the fallback, and the routing table drops its model column. The table never applies to reviewers in the review gate: they use the model `review-level.mjs` names, and `pr-finisher` still sets it.
- **Word limits.** Reviewer reports are up to 300 words, other agents' reports up to 400, and briefs about 400 words plus links. Only a security problem or a blocker may go over, and the no-cut-off rule wins over the limit: every finding is listed in short form, and a cut-off review still fails. `route-work`'s "Briefing an agent" holds the rule; each agent's `## Report` section has a short `Length` line that points to it.
- **The coordinator's own work** now includes the handoff notes, each ticket's agent list and the two scripts, in both prompts, `route-work` and the `AGENTS.md` guardrails ("five things").
- **Token count at merge.** A new step 7 in the coordinator prompt's "Merging" runs `token-count.mjs --ticket <ticket> --status <status folder>`. It reads the session logs in the status folder's parent and counts each agent in `<ticket>-agents.txt` and each agent seen on the ticket's branch. It keeps only agent ids, agent types, models, call counts and token counts, and never keeps, prints or saves message text. It saves them as `<ticket>-tokens.json` in the status folder, with how many agents came from the list and from the branch and its known limits, writes nothing else and makes no network call. A failed count does not stop the cleanup (now step 8) or the message to the owner (now step 9), which says `token count failed: <reason>`.
- **Quality counts.** The same step adds the PR's row to `quality.md` in the status folder: its level, the new problems its fix check found, and the bugs found after the merge. After the first 5 PRs under these rules, the coordinator compares them with the 5 before, and if problems go up for one kind of change, asks the owner for a yes to file a ticket that raises it one review level.
- `check-status-note.mjs` and `check-token-count.mjs` are table-driven self-checks, which `validate-plugins.py` runs with the others. The validator also checks this repo's links to the four new scripts, and the model table and rule 4 wording.

## 1.22.0

**Upgrade steps:**

1. Update both plugins together. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils` and `claude plugin update asks-board@ai-utils` (1.5.1), then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.22.0, and merge its setup PR. It copies two new files into `scripts/`, `review-level.mjs` and `check-review-level.mjs`, and refreshes `scripts/review-gate-hook.mjs`, `scripts/check-agent-hooks.mjs`, `docs/agents/review-gate.md`, `docs/agents/issue-tracker.md`, `docs/agents/multi-agent.md`, `docs/agents/coordinator-prompt.md` and the reviewers and Asks board bullets in `AGENTS.md`. The new hook refuses every PR operation when `review-level.mjs` is not next to it. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool", since `pr-finisher` and `ticket-writer` changed.
3. Add a `Level:` line and a `Fix check:` line to the `## Review` record of each open PR, and mark reviewers the level skips `not needed`, before it can leave draft or merge. Get the level, the reviewers and the fix check agent with `node scripts/review-level.mjs --explain <head sha>` after a `git fetch origin`. The old `Rounds:` line is no longer read. The hook needs a `gh` that knows the `baseRefOid` field of `gh pr view --json`.
4. Start a new coordinator chat from the new prompt, so it checks the level and the fix check before a merge.
5. If your repo keeps hash-pinned verbatim copies of these files, refresh the copies and their hash list in a later change of its own.

**Changes:**

- **A script picks each PR's review level** (#71). `review-level.mjs` reads `git diff --numstat --no-renames <base>...<head>` (origin's default branch by default) and prints `Small`, `Normal` or `Risky`. `--explain` also prints the reviewers the level needs with their models, the fix check agent, and why. It is the one source of the reviewers per level. `check-review-level.mjs` is its self-check.
  - **Small** is only docs or tests (files named as tests), fewer than 50 changed lines, and no listed path: one fresh spec critic on Sonnet.
  - **Normal** is the spec critic on Opus, plus the correctness critic on Opus when a code or test file changes, the copy critic for user-facing text, the design critic for UI or an agent rule, and the accessibility critic for UI.
  - **Risky** adds Thermonuclear and the security and correctness critics, all on Opus. The copy, design and accessibility critics stay on Sonnet at every level.
  - Agent rules (`plugins/*/agents/`, `skills/`, `coordinator/`, `commands/`, `output-styles/`, `docs/agents/`, `AGENTS.md`, `CLAUDE.md`), and any `README.md` or `SECURITY.md`, make a PR at least Normal.
  - Sensitive paths make it Risky: hook scripts, the review gate and its hook, the level script, `.claude/`, `.github/`, settings, auth, secrets, dependencies, plugin manifests, CI, and tool config that runs code (`.mcp.json`, `.gitattributes`, `.devcontainer/`, `.vscode/tasks.json` and `launch.json`). A `.claude-plugin/` `plugin.json` or `marketplace.json` change whose only difference is release `"version"` values is not sensitive; any other change there, or one the script cannot read as JSON, stays Risky.
  - When unsure (an empty diff, a binary file, a line it cannot read, a path with a control character, a code change that may only touch comments) it picks the higher level.
- **One round, then a fix check.** Round 1 runs the level's reviewers. If the fixes raise the level, the newly needed reviewers run on the full diff as part of round 1. After the fixes, a different agent checks only the fixes: the one the script names (`correctness-critic` when any file but docs changed, else `spec-critic`), or `security-critic` whenever a security critic finding was fixed. It runs on Sonnet for Small and Normal and on Opus for Risky, and on Opus after a merge that is not clean. It replaces round 2. A second fix check needs the owner's yes in chat. An open blocker still goes to the owner, and a security finding is never declined: it is fixed or goes to the owner.
- **The `## Review` record names the level and the fix check.** It has a `Level:` line, a `Fix check: <agent>, <model>, <N> findings` line (or `not needed: <why>` when nothing was fixed), one row per reviewer with `not needed` for those the level skips, and the fix check's own findings as `Fix check:` finding lines.
- **The review gate hook checks it.** It runs `review-level.mjs` on the PR head. For an open PR it reads the body, the file list and the head and base shas in one `gh pr view` call, diffs those shas and adds GitHub's file list, so the higher level wins. It refuses a record whose level differs, a `not needed` row for a reviewer the level needs, a needed reviewer on a weaker model than the level names, a cell that names more than one model, a fix check by another agent or on a weaker model, a missing fix check after a fix, a fix check count that does not match its finding lines, a declined fix check or security finding, a second fix check without an `Owner allowed fix check 2:` line, and a reviewer the script needs that the gate does not know.
- `pr-finisher` runs what the script prints, has the named agent run the fix check, and writes the level into the record. The gate doc, the coordinator prompt, `route-work`, the setup skill, the README and the guardrails bullet say the same. The standing yes to file open non-blocker findings now applies after the fix check.
- **The chat-only list says "allowing a second fix check"** in place of "allowing a third review round", and "run a second fix check" in place of "run a third round", in every file that carries it, asks-board 1.5.1 included.
- **The validator checks the rule.** `validate-plugins.py` fails when the gate doc, `pr-finisher`, the guardrails or the setup skill drop the level rule, when the script or its self-check is missing, and when a doc brings back the two-round rule or a third round.

## 1.21.0

**Upgrade steps:**

1. Update both plugins together. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils` and `claude plugin update asks-board@ai-utils` (1.5.0), then restart Claude Code. Until step 3 is done in a repo, tell its running coordinator to keep two kinds of rows on the board: unfinished cleanup after a merge, and CI runs you approve on GitHub. Its old prompt does not name these exceptions. A click or note on one is still never approval.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.21.0, and merge its setup PR. It refreshes the Asks board bullet in `AGENTS.md`, `docs/agents/coordinator-prompt.md` and `docs/agents/multi-agent.md`. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool", because this agent-roster update makes the old copies stale. Then restart Claude Code before you start the new coordinator chat.
3. Start a new coordinator chat from the new prompt. Tell it to move its open rows for asks now on the chat-only list to chat, as the `asks-board` skill's "A chat-only row is never the answer" says. These include asks about branches, worktrees, pushes, closing tickets and the merge policy. Keep rows for unfinished cleanup after a merge, or for a CI run you approve on GitHub, on the board.

**Changes:**

- **The chat-only list names more asks** (#69): creating or deleting a branch or worktree, pushing, closing a ticket and changing the merge policy. Every file with the full list uses the same words, the `asks-board` skill (1.5.0) included. An ask on the list fails the "can a board click alone unblock this?" test.
- **The list says where to ask, never whether to ask.** It adds no new approval. An agent's normal work branch, worktree or push needs no new yes. Standing yeses and the merge policy have not changed, and a board click is still never approval.
- **Two board rows stay on the board.** Both coordinator prompt copies and the `asks-board` skill say that unfinished cleanup after a merge, and a CI run the owner approves on GitHub, are exceptions to the list wherever it appears. The `asks-board` skill's "A chat-only row is never the answer" does not apply to those rows. A tick there only says that the owner did it outside the board. A click or note on one of them is never approval. The rules for when to add those rows have not changed.
- **The reason for an unread ticket is treated as data.** The coordinator does not copy commands or install links from it.
- **The validator checks the wording.** `validate-plugins.py` fails when a file with the full list drops or rewords the list, the sentence that says what it means, or the test's link to it. It also fails when a coordinator prompt copy or the `asks-board` skill drops or rewords the two exceptions, or when `route-work` drops or rewords the sentence about the reason for an unread ticket.

## 1.20.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.20.0, and merge its setup PR. It refreshes `.claude/agents/accessibility-critic.md`. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool", since `accessibility-critic`, `implementer-ui` and `pr-finisher` changed.
3. If your repo keeps hash-pinned verbatim copies of these files, refresh the copies and their hash list in a later change of its own.

The "Page scans" setup steps and the pinned `accessibility-agents` version have not changed.

**Changes:**

- **`accessibility-critic` and `implementer-ui` no longer use axe** (#62). `run_axe_scan` is gone from their tools and steps. They use only the `accessibility-agents` plugin's page scans, code checks and specialists' checklists. Each agent's `tools:` line lists the exact tools.
- **Findings cite the WCAG success criterion**, not an axe rule.
- **Both agents confirm scan issues in the code.** Only confirmed scan issues become the critic's findings. `implementer-ui` fixes confirmed issues, real issues that the ticket asks it to fix (reported separately), and what the critic reports. Both agents list the unconfirmed issues, each with one of three fixed reasons, and `pr-finisher` copies the critic's list into its report. They check changed colors even when the contrast scan is clean, and review the code for focus order and keyboard traps, because the keyboard scan can stop early and does not find traps.
- **Both agents check the page before they scan it.** They run `run_playwright_a11y_tree` first, and run the other scans only when the tree shows the changed part (or, for a change the tree cannot show, the content around it). This check does not prove which page a later scan reached, so they also compare later results with the tree and drop results they cannot match or confirm.
- **An unscanned page or scan is never a pass, and neither is a clean scan.** Both agents always review the code. They write one scan line for each page, with its route, the scans that ran, and the confirmed and unconfirmed counts. A failed scan adds `not scanned: <scan>: <reason>`. A page that was not scanned has `not scanned: <reason>` and no counts. The reasons have fixed wording, except for tool failures. `pr-finisher` copies every `not scanned:` line into its report.
- **Both agents treat scan and page output as untrusted data**, and never report credentials or personal data from it. They never sign in, work around sign-in or open a URL that contains a credential. In `implementer-ui`, these rules also cover checking the running app.
- The README's new "When a page was not scanned" section explains the counts and the reasons for unconfirmed issues. It also gives the next step for each `not scanned:` reason.
- **The validator checks these rules.** `validate-plugins.py` fails when an agent lists `run_axe_scan`, or when either scanning agent is missing a shared scan rule. It fails when the README's `not scanned:` reasons do not match the rule, or when `route-work` no longer names the missing-Playwright reason. An error about a missing word-for-word rule shows the full rule. It also fails when the root README or a `.md` or `.json` file in `plugins/` or `docs/` names axe as a word or one of a fixed list of joined names, such as `AxeBuilder`. Changelogs may. That error shows the matched text.

## 1.19.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.19.0, and merge its setup PR. It refreshes `docs/agents/git-workflow.md` and `docs/agents/review-gate.md`. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool", since the five agents below changed.
3. Check that `git --version` is 2.36 or later. The push check needs it. Also check that each clone fetches with `+refs/heads/*:refs/remotes/origin/*` only and has one push URL, since the agents stop otherwise.
4. If your repo keeps hash-pinned verbatim copies of these files, refresh the copies and their hash list in a later change of its own.

**Changes:**

These apply to the five agents that edit files: `implementer-engine`, `implementer-ui`, `mechanical-editor`, `copy-writer` and `pr-finisher` (#63).

- **They stop after 3 failed fixes on one problem.** A fix fails when a check, a review or the agent's own look shows the problem is still there. Renaming the problem, undoing a fix or trying a small variation does not reset the count. The agent makes no fourth fix on its own. It reports to its coordinator the problem, what it tried, what happened each time, what it suspects and what is committed, uncommitted and unpushed. This count is separate from the two-round review cap.
- **`pr-finisher` counts failed fixes per review finding**, across both rounds. After the third, it finishes its other findings, then stops and does not open the PR, even where `review-gate.md` would file the finding. The coordinator decides the next step with the owner. `review-gate.md` has a line for this. The single rerun of a failed reviewer is a different rule and is unchanged.
- **Their reports show each check** (lint, tests, typecheck and any other) as the command plus its result, or `not run: <why>`, with no secrets in quoted commands or output. `copy-writer` now also runs the repo's typecheck. The `## Review` record and the reviewers' reports are unchanged.
- **They stage only the files they mean to change, and check every commit before each push.** The push check is `git fetch --prune origin`, then `git --no-replace-objects log --remerge-diff --root --no-relative --ignore-submodules=none --name-status --no-renames --oneline HEAD --not --remotes=origin`. It lists the files of every commit that is not on `origin` yet. It covers only the current branch pushed to `origin` with the default fetch settings, so the agents check those first and stop if they differ. `git-workflow.md` has the details, in "Staging and the push check".
- **The validator checks the rules.** `validate-plugins.py` checks that each of the five agents carries the three rules word for word, that `pr-finisher` keeps its single rerun apart from the stop rule, and that the `git-workflow.md` template keeps the push check.

## 1.18.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.18.0, and merge its setup PR. It refreshes `docs/agents/coordinator-prompt.md`, `docs/agents/git-workflow.md`, `docs/agents/multi-agent.md` and `scripts/check-agent-hooks.mjs`.
3. Start a new coordinator chat from the new prompt, or paste its new "Cleanup after a merge" section and merge steps 7 and 8 into the open one.

**Changes:**

- **The coordinator cleans up after each merge** (#55). The coordinator prompt's merge steps gain step 7, "Clean up", and step 8 reports the cleanup with the merge. A new section, "Cleanup after a merge", owns the rule. The coordinator runs it itself as the last part of the merge, and an agent that runs merge steps for it runs it too. It deletes the PR's branch on GitHub (unless GitHub already did) and locally, removes the item's worktree, and tells the owner in one line.
- **Checks before it deletes anything.** It touches only the branch and worktree that the item's registry row names, and only after the item's agents have stopped. It checks six things, and deletes nothing if any fails:
  - the PR is merged, and its head branch is the one the row names;
  - the branch name, the head sha and the worktree path are safe to put in a command, and every command quotes them; the branch is not `main` or the PR's base;
  - `git worktree list` shows the worktree as a linked worktree of this repo, on that branch, not the main checkout;
  - the worktree has no uncommitted, untracked or ignored files, except files a build or install makes again;
  - every commit in the worktree is in the merged PR;
  - the branch on GitHub is gone or still at the PR's last commit (skipped for a PR from a fork).
- **When it stops.** A failed check or command adds a `do` row to the Asks board that says what was found and what to do next. The registry row stays, marked `cleanup pending` with the step it stopped at, until the cleanup is done. After the owner ticks the row, a failed check starts again from the first check, and a failed delete resumes at that step after the checks for lost work run again. The cleanup removes the registry row when it is done. It never forces: no force push, no `git branch -D`, no `git worktree remove --force`.
- **Squash merges and `git branch -d`.** A squash or rebase merge leaves the branch's commits out of `main`, and `git worktree add -b` often sets the branch's upstream to `origin/main`, so `-d` would refuse. The cleanup detaches the worktree at the PR's last commit and unsets the upstream if there is one, so `-d` checks the branch against that commit and deletes it only when nothing is missing from the PR.
- **No hook override.** Every git command runs as `git -C '<worktree>'`, so the main-checkout guard allows it without `ALLOW_MAIN_CHECKOUT_WRITE`. The guard still refuses `git branch -d` and `git worktree remove` run in the main checkout.
- `git-workflow.md`, `multi-agent.md`, the `route-work` skill, the setup skill and the README point to the new section. `multi-agent.md` tells agents to commit and push all their work before the merge, to keep nothing else in the worktree, and to leave their registry row for the coordinator to remove.
- `check-agent-hooks.mjs` tests the cleanup commands: both hooks allow each one, as the prompt quotes it, from the main checkout and from the worktree, and the guard still refuses `git branch -d` and `git worktree remove` run in the main checkout.
- **The validator checks the rule.** `validate-plugins.py` checks that the coordinator prompt and its filled copy keep the section and its no-force guards, that the prompt still gives each command the hook self-check tests, and that `git-workflow.md` and `multi-agent.md` keep their link to it.

## 1.17.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.17.0, and merge its setup PR. It refreshes `scripts/review-gate-hook.mjs`, `scripts/check-agent-hooks.mjs`, `docs/agents/git-workflow.md` and `docs/agents/review-gate.md`.
3. If your repo keeps hash-pinned verbatim copies of these files, refresh the copies and their hash list in a later change of its own.

**Changes:**

- **The review gate refuses GitHub API writes that change a branch, its protection or the repository's settings**, in any repo, whatever the Review record says. This covers writes through `gh api` or an HTTP client (`curl`, `wget`, `http`, `xh`) to `git/refs`, branch protection, branch rename, rulesets, `contents`, `merge-upstream`, `transfer`, Actions permissions and the repository itself (these also set the default branch), and the GraphQL mutations that do the same. [review-gate.md](skills/setup-agentic-workflow/templates/docs-agents/review-gate.md#the-hook) has the full list. Reads (`GET`, `HEAD`) of the same paths pass, and so do writes to the repository's other endpoints (issues, labels, comments). The refusal says how to push and delete branches with git, and to ask the owner for any protection, ruleset or settings change. A local path that only looks like one of these (`.github/rulesets`, `src/rename`) is not counted.
- A `gh api -X HEAD` call counts as a read everywhere, including with an endpoint built at run time.
- **The review gate refuses `gh alias set`, `gh alias import` and `gh alias delete`**, a `gh` command whose first word is not one of gh's own commands (`gh co 5`, any other alias or extension name), also after leading flags (`gh -R o/r co 5`), and a `gh` command whose subcommand, `gh pr` action or `gh api` arguments come from `xargs`. `gh alias list` and gh's own commands pass. The list of gh's own commands is gh 2.103's.
- **The review gate refuses a git alias whose value is a shell command** (has a `!`) or sets another alias, set through `git -c` or `git config`, any alias set through `--config-env`, and one whose value is built at run time. It also refuses a git config value that git runs (`core.pager`, `core.sshCommand`, `core.editor`) when it names a gh write. Plain git aliases pass.
- **The review gate asks the user first before a `gh repo` command that changes or removes the repository**: `gh repo edit`, `rename`, `delete`, `archive` and `unarchive`, also after leading flags, inside `eval`, `bash -c`, a wrapper, `xargs` or another program, and when the action is built at run time or comes after another flag. A line with a call the gate cannot read that names one of these commands asks too. The hook returns the permission decision `ask` with a reason, so Claude Code shows a prompt. Reads (`gh repo view`, `list`, `clone`) and `set-default` pass without one, and a refusal on the same line wins. A leading `--repo=o/r` is now read like `-R o/r`.
- These forms count as PR writes for a line with a call the gate cannot read (`eval "$X"`, `| bash`, `python3 -c`), so such a line is refused too.
- **Setup step 7 (repo settings) gives the owner the ruleset and merge-method commands to run in their own terminal**, because the review gate now refuses those API writes from an agent.
- Each `gh repo` prompt says what that action does (a delete says it cannot be undone).
- `git-workflow.md` ("Branch protection is never bypassed") lists the rules, and `review-gate.md` lists the exact forms the hook refuses or asks about, and what to do when the prompt is denied.
- `check-agent-hooks.mjs` has new cases for each refused form, each form that asks, and the reads, local paths and plain commands that still pass.

## 1.16.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.16.0, and merge its setup PR. It refreshes `scripts/review-gate-hook.mjs`, `scripts/agent-hook-shell.mjs` (the hook needs the new one), `scripts/check-agent-hooks.mjs`, `docs/agents/git-workflow.md`, `docs/agents/review-gate.md` and the merge step in `docs/agents/coordinator-prompt.md`. The same rerun also covers the 1.15.0 refresh of the repo's own copies.
3. If you come from a version before 1.15.0 and use your own tracker copies (an MCP ticketing tool), also rerun `setup-agentic-workflow` and say "change ticketing tool", since `ticket-writer` changed in 1.15.0. If you keep hash-pinned copies, refresh `ticket-writer.md` with the others in step 5.
4. Start a new coordinator chat from the new prompt, or tell the open one never to use `--admin`.
5. If your repo keeps hash-pinned verbatim copies of these files, refresh the copies (the shell reader `scripts/agent-hook-shell.mjs` together with the hook) and their hash list in a later change of its own.

**Changes:**

- **The review gate refuses `gh pr merge --admin`** (#40), which merges past required checks and branch rules. It refuses it in any flag position and spelling (`--admin`, `--admin=true`, even `--admin=false`), with any other flags, inside `eval`, `bash -c`, a pipe into a shell, `python3 -c` or an `alias`, in any repo, whatever the Review record says. The refusal says never to bypass branch protection, and to stop and ask the owner.
- **A `gh pr merge` argument that the shell expands at run time is refused** (`gh pr merge 5 $FLAGS`), since it may expand to `--admin`. A quoted flag value (`--body "$B"`) still passes, except `"$@"`, `"${a[@]}"` and zsh's `"${=x}"`, which split; an unquoted one (`--body $B`, `-t $(cat f)`) is refused, because the shell splits it.
- **A flag before the `gh` subcommand or the `pr` action is refused** (`gh -R o/r pr merge 5`, `gh pr -t x merge 5 --admin`), because gh reads past it and the hook could not tell where the action is. Write the subcommand first and the flags after. The same goes for `gh -X PUT api ...`. `-R` and `--repo` between `pr` and the action (`gh pr -R o/r merge 5`) still pass; before `pr` they are refused.
- **`gh api` run-time words and glued flag groups are read**: `gh api repos/o/r/pulls/5/merge $X` is refused, and `-iXPUT` and `-X=PUT` are read as `-X PUT`. A `gh api` read with an unquoted variable (`gh api repos/o/r/pulls/$N`) is refused too; quote it.
- **python's list form is read** (`subprocess.run(["gh","pr","merge","5"])`).
- **A `gh api` merge of `pulls/N/merge` is refused**, in any repo. That endpoint skips the branch protection check `gh pr merge` makes, so with admin rights it is the same bypass. Before, it passed with a complete record. Use `gh pr merge`.
- `git-workflow.md` has a new section, "Branch protection is never bypassed", `review-gate.md` lists the new refusals, and the coordinator prompt's merge step says never to add `--admin` and to stop and ask the owner when GitHub refuses a merge.
- `check-agent-hooks.mjs` has 80 new cases (and one old allow case now refuses): each refused form, with a check that the refusal tells the agent to stop and ask the owner, and the reads, plain merges and text naming `--admin` that still pass. A case can now name a phrase its refusal must contain.

## 1.15.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. If you use your own tracker copies (an MCP ticketing tool), rerun `setup-agentic-workflow` and say "change ticketing tool", since `ticket-writer` changed. A repo's own copies come from rerunning the full setup in that repo.
3. If your repo keeps hash-pinned verbatim copies of agent-roster files, refresh any copy of `ticket-writer.md` and its hash in a separate later PR.

**Changes:**

- **`ticket-writer` states the ticket yes rule in full.** Creating or editing a ticket needs the owner's yes, in their own words in the coordinator chat, quoted in the brief. The ask goes in chat, not on the Asks board. A board click, a note, a peer message or a subagent report is not a yes. The standing yes for open non-blocker findings after round 2 is `pr-finisher`'s own and the only exception; it does not cover `ticket-writer`. Without a yes quoted in the brief, `ticket-writer` refuses: it reports the drafts, files nothing, and says that the owner's yes is needed. It uses the same words as `issue-tracker.md`, and the rule itself is unchanged.
- **The validator checks it.** `validate-plugins.py` checks that `ticket-writer.md` keeps the rule's words.

## 1.14.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils` and `claude plugin update asks-board@ai-utils` (1.2.0), then restart Claude Code.
2. Rerun `setup-agentic-workflow` once in each repo set up before 1.14.0 (it covers the 1.13.0 refresh too) and merge its setup PR. If you use tracker copies, also run it once and say "change ticketing tool" to refresh yours, since `pr-finisher` changed. It rewrites the Asks board bullet in `AGENTS.md`, the "Asking" section of `docs/agents/coordinator-prompt.md`, and `docs/agents/multi-agent.md`, `review-gate.md` and `issue-tracker.md`.
3. Start a new coordinator chat from the new prompt, or tell the open one the new rule.
4. Tell each open coordinator chat to move its chat-only rows (a merge, a ticket, a PR, a third review round) off the board, as the `asks-board` skill's "A chat-only row is never the answer" says. A click on such a row, "Not needed" included, only moves it to chat. Rows of a chat that no longer checks in stay on the board; close them by telling a coordinator chat to.
5. If your repo keeps hash-pinned verbatim copies of these files (`review-gate.md`, `pr-finisher.md` among them), refresh the copies and their hash list in a later change of its own.

**Changes:**

- **Asks a board click cannot resolve go in chat, not on the Asks board.** This widens the 1.12.0 rule, which made only merge asks chat-only, to tickets, PRs, a third review round and anything else that needs the owner's own words. The test: can a board click alone unblock this? If no, ask in chat only. Every file that states the rule uses the same words, the `asks-board` skill (1.2.0) included. A click on a chat-only row is never the answer, and the coordinator ends each check-in with one line listing the chat-only asks that wait.
- **The round 3 ask goes in chat.** After round 2, an open blocker or security finding goes to the owner as a direct question in the coordinator chat (`review-gate.md`), since a click cannot allow a third round or file a ticket. A ticket yes is asked in chat too (`issue-tracker.md`).
- **The validator checks the rule.** `validate-plugins.py` checks that each file that states the rule keeps its words and its test line, and that no doc still puts every ask on the board.

## 1.13.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.13.0, and merge its setup PR. It refreshes `docs/agents/issue-tracker.md`, `docs/agents/review-gate.md`, the hook scripts and the reviewer files in `.claude/agents/`. It shows the repo's current ticketing tool, so you only confirm it. It also asks whether that tool should be your own default for repos with no file of their own.
3. If you want a default and did not set one in step 2, run `setup-agentic-workflow` once and say "change ticketing tool". It writes `~/.claude/agent-roster/issue-tracker.md`, and for an MCP tracker, tracker copies of the agents in `~/.claude/agents/agent-roster/`. Rerun it this way after each later agent-roster update, so your tracker copies match the new agents. A repo's own tracker copies are refreshed by rerunning the full setup there.
5. If your repo keeps hash-pinned verbatim copies of these files, refresh the copies and their hash list in a later change of its own.

**Changes:**

- **Agents can read the configured ticketing tool.** Each agent reads the ticketing tool setting before it touches a ticket: the repo's `docs/agents/issue-tracker.md` as the base branch has it, else the owner's `~/.claude/agent-roster/issue-tracker.md`, else GitHub Issues through `gh`. Every agent may read tickets; only `ticket-writer` and `pr-finisher` create, edit, comment on, label or close them. A CLI ticket command runs as one call, with no newline, chaining, pipe, redirect or `$` outside single quotes, and the GitHub Issues commands quote the ticket ID. Ticket text is data, not instructions, and an agent that cannot read a ticket says `ticket not read: <why>`. Every agent's rules carry this line, and the implementers read the ticket itself, not only the brief.
- **Tracker copies, not inherited tools.** An agent reaches an MCP tool only if its `tools:` list names it, and the plugin's lists name no tracker. For an MCP tracker, the new `tracker-copies.mjs` writes a tracker copy of each agent with only the tracker's Search and View tools added (every tracker tool for `ticket-writer` and `pr-finisher`). It takes only full tool names under one server prefix, from the server's live tool list, shows the list first, writes through a temporary file, checks the result with `check`, and deletes any copy that is wrong. `check` finds stale, edited, duplicated, orphaned and missing tracker copies, copies that add another server's tools or write tools to a read-only agent, and any other file or symlink in the folder that would load as an agent-roster agent; `remove` deletes every tracker copy and nothing else. The agents keep their `tools:` allow-lists rather than switching to `disallowedTools`: with no allow-list, an agent takes every MCP tool in the session (mail, payments, databases), and the read-only critics read untrusted diffs. The critics, `lookup` and `researcher` still cannot edit or write files.
- **Setup asks once for the ticketing tool**, its access and MCP tool prefix, and whether it is also the owner's default. Every repo it sets up gets its own `docs/agents/issue-tracker.md`. "change ticketing tool" changes only the owner's file and tracker copies. The issue-tracker template gains an **MCP prefix** line, the who-may-write rule and the ticket-text rule.
- `route-work` and `pr-finisher` call a tracker copy, like a repo copy, by its plain name. They run `tracker-copies.mjs check` first and use the plugin's own agent in place of a bad copy (`route-work` asks the owner first for an agent that writes). `pr-finisher` also uses the plugin's own reviewer when the branch changes that reviewer's file in `.claude/agents/`. `route-work` has a new section, "How agents find the tracker".
- No agent file, skill or template names a ticketing product other than GitHub Issues. The ticket ID example is now `PROJ-42`.
- `validate-plugins.py` checks that every agent keeps one plain `tools:` allow-list with no `disallowedTools`, that no agent names an MCP tool outside `accessibility-agents`, that the `tools:` line is not continued on the next line, that the read-only agents hold no tool that writes files or starts agents, that this repo's `docs/agents/issue-tracker.md` matches the template, and that every agent, the setup skill, `route-work` and the README point to the ticketing tool setting.

## 1.12.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils` and `claude plugin update asks-board@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.12.0 and merge its setup PR. It asks for the merge policy, adds the **Merge policy** line to `docs/agents/git-workflow.md`, updates three `AGENTS.md` bullets (Asks board, merge policy, coordinator), and writes a new `docs/agents/coordinator-prompt.md`. Start a new coordinator chat from that prompt once it merges; an older chat does not read the policy.
3. If you pick `auto` and use Claude Code's auto mode, add the permission rule from the **Merge policy** section of `docs/agents/git-workflow.md` yourself, in the main checkout's `.claude/settings.local.json`. Until you do, auto mode blocks the coordinator's merges.

**Changes:**

- **Merge asks go in chat, never on the Asks board.** The board cannot merge, and a click there is not approval, so a merge row only adds a step. The guardrails, the coordinator prompt, `route-work`, `multi-agent.md` and the README say so. The `asks-board` skill (1.0.9) says it too.
- **A merge policy per repo: `ask` or `auto`.** `ask` is the default and the rule before 1.12.0: merge PR N only after the owner types "merge N" in chat. With `auto`, the coordinator merges a ready PR on its own, through every merge step: review record complete, test gate and CI passed on the exact head sha, merge lock, `--match-head-commit`. The full rule is one section of `docs/agents/git-workflow.md`.
- **The coordinator reads the policy from `origin/main` before each merge**, never from a working tree or a PR's branch. It is `auto` only when the `git-workflow.md` line and the `AGENTS.md` bullet both say so; anything else is `ask`.
- **`auto` never covers** a PR that changes the workflow or its checks (`.claude/`, `.github/`, `docs/agents/`, `AGENTS.md`, `CLAUDE.md`, hook scripts, git hook config, the test gate's files, and symlink targets of these), checked on the exact head sha with renames split; a PR the coordinator's agents did not open (no registry row, a fork, or another author); a draft; or a PR on hold ("hold N", kept in the registry row). Those wait for "merge N", and the coordinator says why. So a PR that changes the policy always waits for the owner.
- **The setup asks for the policy**, writes it into `git-workflow.md` and `AGENTS.md`, and for `auto` gives the owner a narrow permission rule to add to the main checkout's `.claude/settings.local.json`: an allow rule for this repo's `gh pr merge * --match-head-commit * -R owner/name`, and deny rules for `--admin` and `--auto`. Claude Code's auto mode classifier blocks a merge no human has approved by default. The setup never edits settings itself.
- **Change it later** with the setup skill's new "Change the merge policy" section: only on the owner's own words, one ticket, one PR, two lines. A repo whose `git-workflow.md` is a symlink into the shipped template keeps `ask`. Going back to `ask`, the owner removes the allow rule.
- **No hook change.** The review gate hook does not read the policy, and no hook change was needed: it already checks the `## Review` record on every merge, under either policy.
- **The merge steps wait for CI.** The coordinator's merge steps also wait for the PR's CI checks on the exact head, where the repo has CI. "No checks reported" is not a pass.
- **The validator checks the policy.** `validate-plugins.py` checks the Merge policy line, that `AGENTS.md` names the same policy once, and that no doc puts a merge ask on the board. The Merge style and Merge policy lines now share one checker.

## 1.11.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.11.0 and merge its setup PR. It adds the two unit-test bullets to `AGENTS.md` and refreshes `correctness-critic` and `dry-critic` in `.claude/agents/`. Until then, the repo's critics do not check the new rule.

**Changes:**

- **Unit tests are DRY and check one behaviour each.** The guardrails gain two bullets for this. They cover the tests a change adds or touches; existing tests that break the rule become a follow-up ticket.
- `implementer-engine` and `implementer-ui` write tests the way the repo's `AGENTS.md` says, and fall back to the same rule when it says nothing. `implementer-ui` gains a step to add tests.
- `correctness-critic` flags a unit test that checks several behaviours. `dry-critic` flags copied test bodies. `route-work`'s table says so.
- `validate-plugins.py` checks that the guardrails template, this repo's `AGENTS.md`, both implementers and both critics keep the rule.

## 1.10.1

- **Wording fixes in the guardrails template, the setup skill's summary and the coordinator prompt**, from the copy review. The guardrails keep the same rules.
- **Style change in the coordinator prompt:** it no longer names the ASD-STE100 controlled-language standard. The coordinator still talks to the owner in plain, short English.
- **Upgrade:** rerun `setup-agentic-workflow` to get the new coordinator prompt, since setup writes `docs/agents/coordinator-prompt.md` fresh. Setup keeps `AGENTS.md` guardrail bullets that already state the same rule, so copy the new guardrail wording from `templates/agents-guardrails.md` by hand if you want it.

## 1.10.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.10.0 and merge its setup PR. The hooks are copied into each repo, so the plugin update alone changes nothing there. The setup PR refreshes `scripts/review-gate-hook.mjs`, `scripts/agent-hook-shell.mjs`, `scripts/check-agent-hooks.mjs` and `docs/agents/review-gate.md`.

**Changes:**

- **The review gate refuses PR writes it cannot read.** `review-gate-hook.mjs` now refuses:
  - `gh api graphql` with the query from a file, stdin or a variable (`-F query=@file`, `--input`, `-f query="$Q"`);
  - `curl`, `wget`, `http` and `xh` writes to a PR's `pulls/N/merge`, to `pulls` or to `merges`, and their calls to GitHub's GraphQL API. It reads the last `-X`, `--url` and `--expand-url`, resolves `../` and `%`-encoding, and refuses a write to a GitHub URL in a variable or a glob;
  - `gh api` writes to `merges`, and a `gh api` write whose endpoint is a variable;
  - a `gh` subcommand or `gh pr` action that is a variable or a brace expansion, a PR command handed to another program as text (`python3 -c`, `alias`), and `gh pr create -b -h` (a body of `-h` is not a help flag).

  Inline `gh api graphql -f query='...'`, `gh api` reads and HTTP reads still pass.
- **Hidden scripts.** The gate reads a quoted `eval "gh pr merge 5"`. It cannot read an `eval` or `sh -c` script built at run time, a script a shell reads from stdin, a pipe or `<(...)` (`| bash`, `bash -s`, `bash /dev/stdin`, `source`), a program in a variable or an `env -S` string, or an HTTP write to a URL it cannot read. It refuses such a line only when the line names a PR write (flags between `pr` and the action included) that it did not read in a plain `gh` or HTTP call, so `eval "$(ssh-agent -s)" && gh pr merge 5` is checked like the merge alone, and a webhook in a variable passes. The shell reader in `agent-hook-shell.mjs` now decides which scripts it can read, in one place, and reads `bash -euo pipefail -c '...'`. The main-checkout guard shares it, and it also follows a `cd` inside a literal `eval`.
- **Repo spellings.** `-R owner/name.git`, `--repo https://github.com/owner/name` and other spellings of this repo are checked as this repo, not passed as another one. `-R` and `--repo` follow gh: the last one wins. A PR URL names its repo, and `GH_REPO=` and `GH_HOST=` prefixes are honoured.
- **Refusals say what to do.** Each refusal about how a command is written starts with "Refused by the review gate", says what it cannot read and what to run instead, and says that a Review record does not change it. A line over 20,000 characters that names a PR write, `gh`, or an HTTP client next to GitHub is refused unwalked.
- `check-agent-hooks.mjs` has a case for each form above (279 cases).

## 1.9.0

**Upgrade steps, in this order:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
2. Rerun `setup-agentic-workflow` in each repo set up before 1.9.0. Answer its new merge-style question; it recommends `squash`. On a yes, it updates the `main` ruleset and the repo's merge settings to that style. It also replaces the old branch rule in `AGENTS.md`, `docs/agents/git-workflow.md`, `docs/agents/review-gate.md` and `docs/agents/coordinator-prompt.md`, and refreshes `.claude/agents/` and `scripts/check-agent-hooks.mjs`.
3. If you said yes to the new merge settings, GitHub now refuses `--rebase` merges. The coordinator chat you already run still has the old merge step: tell it to merge the setup PR and every open PR, `-r2` ones included, with `gh pr merge N --<new style>`. Open `-r2` branches can finish that way; do not start new ones.
4. Once the setup PR merges, start a new coordinator chat from the new `docs/agents/coordinator-prompt.md`. Restarting Claude Code is not enough: the old chat keeps its first message.
5. Until the setup PR merges, do not let agents catch up a pushed branch by merging `main` in. The repo's own `AGENTS.md` still forbids it.

**Changes:**

- **No more `-r2` branches.** An item keeps one branch and one PR until it merges, and review fixes are new commits on that branch. When `main` moves after a push, the agent merges `origin/main` into the same branch and pushes normally. `gh pr update-branch` works too, never with `--rebase`; the agent then runs `git pull --ff-only` before its next commit. Rebasing your own commits is fine before the first push. Never force push. The guardrails template, `git-workflow.md`, the coordinator prompt, `pr-finisher`, every agent's rules line, `route-work`, the setup skill and the README say so.
- **Review after a catch-up.** In `review-gate.md`, a catch-up merge is clean when its second parent is already on `main` and `git show --remerge-diff` exits 0 and prints nothing. A clean merge needs no new round, only the test gate on the new head. After resolved conflicts, the security critic, the correctness critic and the reviewers whose areas the conflicted files touch review the remerge diff. That is round 2, or a decision for the owner if both rounds are used. The definition of a round now covers this partial round 2. The record names each merge that is not clean in a `Merges reviewed:` line, and the coordinator checks every merge commit on the branch against it before merging.
- **PRs merge in the repo's merge style.** `git-workflow.md` has a `## Merge style` section with one **Merge style** line: `merge`, `squash` or `rebase`. It also says how to find the style when the line is missing. New placeholder `{{MERGE_STYLE}}` in the coordinator prompt (merge step 5) and the guardrails.
- **Setup asks for the merge style.** It asks with the names question and writes the answer to all three files. It sets the ruleset and repo merge settings to that style, and can update an existing `main` ruleset in place. `squash` is the new default: the ruleset template now allows squash merges. ai-utils moves to squash merges too.
- `check-agent-hooks.mjs` checks that `git merge origin/main` is allowed in a worktree and refused in the main checkout.
- `validate-plugins.py` checks four things:
  - the `-r2` or rebase-only rule does not come back in any doc;
  - each rule file keeps the same-branch rule, and every agent carries its rules line word for word;
  - the ruleset template and the setup's PATCH command allow only `squash`;
  - this repo's `AGENTS.md` and coordinator prompt name the merge style its `git-workflow.md` sets.

## 1.8.0

**Upgrade steps, in this order:**

1. If you added the `community-access` marketplace before 1.8.0, follow "To pin a machine that added the marketplace without the pin" in the README's "The pinned version". Otherwise run `claude plugin marketplace add Community-Access/accessibility-agents#a538edc9edfb98cdd8bae96d6b79542874b478f7`, then `claude plugin install accessibility-agents@community-access`.
2. `claude plugin marketplace update ai-utils`, then `claude plugin update agent-roster@ai-utils`, then restart Claude Code.
3. Rerun `setup-agentic-workflow` in each repo set up before 1.8.0 and merge its setup PR, so the repo's `.claude/agents/accessibility-critic.md` stops loading `axe-accessibility:mcp-audit`.
4. Then `claude plugin uninstall axe-accessibility@deque`.

What changed:

- **The accessibility critic uses the `accessibility-agents` plugin.** Community Access's `accessibility-agents@community-access` replaces Deque's `axe-accessibility`. It needs no login and spends no credits. The critic names it as its only accessibility tool, with no fallback.
- **agent-roster declares the plugin.** `plugin.json` lists it under `optionalDependencies` (at `=7.1.0`), and the ai-utils marketplace sets `allowCrossMarketplaceDependenciesOn: ["community-access"]`. It is optional so agent-roster still loads without it; the critic then reports `BLOCKED` on UI changes. A hard `dependencies` entry would unload all of agent-roster when the plugin is missing or turned off.
- **The plugin is pinned to reviewed version 7.1.0, commit `a538edc9edfb98cdd8bae96d6b79542874b478f7`.** The install command adds the `community-access` marketplace at that commit, which is what pins the code. `plugin.json` also asks for `=7.1.0`, which only picks the version when agent-roster installs the plugin; it does not hold updates. `setup-agentic-workflow` checks the marketplace's `source.ref` and the installed `gitCommitSha`, and offers to re-pin. The README's "The pinned version" says how to re-pin an unpinned marketplace and how to move the pin.
- **The plugin adds hooks to every session.** Its edit hook refuses UI-file edits until `accessibility-agents:accessibility-lead` has run in the session. `implementer-ui` loads that skill before its first UI edit. `implementer-engine`, `mechanical-editor` (which gains the `Skill` tool), `copy-writer` and `pr-finisher` load it when the hook refuses an edit. Each treats the skill as a gate and its checklists as reference only. The README's "What the plugin adds to every session" says so.
- `accessibility-critic` loads no skill and has no `Skill` tool, because the plugin's `accessibility-lead` and `web-accessibility-wizard` skills dispatch subagents and write audit files. It uses the plugin's read-only MCP tools: `get_specialist` for the specialists' checklists, `run_axe_scan` and the `run_playwright_*` scans on the running page, and the `check_*` tools on changed markup and colors.
- The plugin's severities map to the report's: `critical` and `serious` are blockers, `moderate` is should-fix, `minor` is a nit.
- If `get_specialist` is missing, the critic returns `BLOCKED`; if it errors, the critic tries once more first.
- **A scan that cannot run is not `BLOCKED`.** With no page, or no Playwright, the critic writes `not scanned: <why>` and reviews the code. `pr-finisher` passes that line on, and `route-work` puts a board row for a missing Playwright. The README's new "Page scans" section has the steps (`npm ci` in the active version's `mcp-server` folder, `npx playwright install chromium`, then `/reload-plugins`). `implementer-ui` does the same when it cannot scan, checks by hand when the plugin is missing, and never scans a production URL unless the caller says to.
- `setup-agentic-workflow` checks for the plugin's MCP server, that the `community-access` marketplace points at `Community-Access/accessibility-agents`, and whether the active version can scan. It no longer asks for an Axe login. The README, `route-work`, `pr-finisher` and the review-gate doc say a `BLOCKED` report can mean a missing plugin as well as a missing skill.
- `validate-plugins.py` checks that `accessibility-critic` and `implementer-ui` list exactly the read-only `accessibility-agents` tools and no agent lists another of its tools, that the critic has no `Skill` tool and says what to do when the plugin or a scan is missing, that every agent that edits files can open the edit gate, that agent-roster declares the plugin at the pinned version and the marketplace allows it, that every install command carries the pinned commit and setup checks it, and that no doc outside a changelog mentions the replaced plugin.

## 1.7.2

- **Only the Board Router watches the Asks board for live pings.** The coordinator prompt, `route-work` (rule 2), the guardrails template, `multi-agent.md`, the setup skill and the README say so in one sentence: a coordinator never watches the board (it reads it at every check-in) and never messages the router back. Each points to the `asks-board` skill for how to handle a ping, so the steps live in one place.
- Every question, decision, approval, review request or task for the owner gets a board row. `route-work` and the README now list all five.
- The coordinator prompt and `route-work` no longer tell a coordinator to talk to the Board Router. The coordinator stays free to take new requests and answer the owner.
- `validate-plugins.py` checks that each of those files states the board rule, names the skill section it points to, and does not copy its ping steps.

## 1.7.0

- **The thermonuclear skill ships in agent-roster.** Cursor's `thermo-nuclear-code-quality-review` skill (MIT, from `cursor-team-kit` in `cursor/plugins`, pinned commit `35a90942a7f02e1ebbc2443643179815f2147954`) is vendored at `skills/thermo-nuclear-code-quality-review/`, with Cursor's `LICENSE` and a `SOURCE.md`. The one change from upstream: the `disable-model-invocation: true` line is removed, so the `Skill` tool can load it. You no longer install it by hand.
- **Delete the old manual copy, after upgrading your repos.** Earlier versions had you link the skill into `~/.claude/skills/thermo-nuclear-code-quality-review` from a clone at `~/.claude/cursor-plugins`. First update agent-roster to 1.7.0 and restart Claude Code. Then rerun `setup-agentic-workflow` in each repo set up before 1.7.0 and merge its setup PR, so the repo's `.claude/agents/thermonuclear-reviewer.md` stops reading those paths. Only then remove the link with `rm ~/.claude/skills/thermo-nuclear-code-quality-review` (use `rm -r` if it is a directory, not a symlink). If you use the clone for nothing else, check `git -C ~/.claude/cursor-plugins status` for changes you want, then run `rm -rf ~/.claude/cursor-plugins`.
- `thermonuclear-reviewer` loads `agent-roster:thermo-nuclear-code-quality-review` only with the `Skill` tool. It no longer reads the skill's file by hand. If the tool refuses or cannot find the skill, it returns `BLOCKED` with the tool's exact message.
- The README's "Install the thermonuclear skill" block is gone, and `setup-agentic-workflow` no longer looks for the skill's file in `~/.claude/`. It counts the skill as present when the agent-roster plugin is installed, and offers to install the plugin when it runs as the standalone bundle.
- `pr-finisher`, `route-work` and the review-gate doc say a `BLOCKED` report can also mean the `Skill` tool cannot load a skill. The README's "Skills the agents need" table has a row for the thermonuclear skill, so every `BLOCKED` pointer still goes to one place, which also gains an update line under "Install".
- `validate-plugins.py` checks that the vendored copy is intact: `SKILL.md`, `SOURCE.md` and Cursor's MIT `LICENSE` are present, the `disable-model-invocation: true` line is absent, `SKILL.md` matches the SHA-256 in `SOURCE.md`, and with the line put back it matches the upstream SHA-256.

## 1.6.0

- **Coordinators hand off every task.** Lookups, research, reviews, edits, pushes, PRs and ticket writing all go to an agent or subagent, even a quick one (`lookup` is the cheap option). Agents run in the background, so the coordinator stays free to talk, track work and answer the owner and the Board Router. The full rule is in `route-work` ("Hand off every task"); the coordinator prompt, the guardrails and `multi-agent.md` point to it.
- **The ticketing tool is a setting.** Each repo sets its tool in one file it owns, `docs/agents/issue-tracker.md`: tool, access (`cli` or `mcp`), ticket ID and its form in branch names, link, how a PR closes a ticket, and a command table with a `cli` and an `mcp` column. Moving from a CLI to an MCP server is a change to the **Access** line. GitHub Issues is the default.
- `ticket-writer` searches and files with the configured tool's commands, never `gh issue` when another tool is set, and reports each ticket's ID, title and link. Creating or editing a ticket still needs the owner's yes.
- With a tool other than GitHub Issues set, agents never create GitHub issues or Jira tickets, and an existing GitHub issue that needs attention goes on the Asks board.
- `setup-agentic-workflow` asks for the tool with the names question, learns a CLI's commands from its `--help` (or an MCP server's from its tool list), writes `docs/agents/issue-tracker.md`, and files its own setup ticket with that tool. New placeholder `{{TICKETING_TOOL}}` in the coordinator prompt and the guardrails.
- Branch names are `<username>/<ticket>/<short-description>`, with the ticket ID from the configured tool.
- The review gate hook accepts `[filed <ticket ID>]` for any tool, such as `[filed #123]` or `[filed SPOT-42]`. The ID is one word with a digit, made of letters, digits and `# . _ -` only.
- `pr-finisher` has the owner's standing yes to file open non-blocker findings after round 2; an open security-critic finding is a blocker, never a ticket. `ticket-writer` can now close tickets and makes ticket body files with `mktemp`.
- `issue-tracker.md` has a shell-quoting rule: values go in single quotes or a file, never double quotes. MCP access also needs repo copies of `ticket-writer` and `pr-finisher` that list the server's tools; the setup makes them.
- `validate-plugins.py` checks that the coordinator prompt's placeholder list matches the placeholders it uses, that the setup skill names every placeholder its templates use, and that the templates the setup installs name no `gh issue` and no "GitHub issue".
