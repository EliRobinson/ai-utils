## Guardrails

- **Work in your own git worktree.** Never write in the shared main checkout, and never touch a worktree you did not create. A write there can silently destroy another agent's uncommitted work. A hook refuses tree-changing git in the main checkout; prefix one command with `ALLOW_MAIN_CHECKOUT_WRITE=1` only when it must run there, and say so. See [docs/agents/git-workflow.md](docs/agents/git-workflow.md).
- **One item, one worktree, one branch, one PR, one editing agent at a time.** Branch off `origin/main`. Mixed changes are hard to review and hard to revert.
- **Name every branch `<username>/<ticket>/<short-description>`**. `<username>` is `{{BRANCH_USER}}`. `<ticket>` is the ticket ID in {{TICKETING_TOOL}}, written as [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) shows for branch names; file the ticket first if there is none (a one-line ticket is fine). In a repo with no ticketing tool, use `no-ticket`. Anyone can then tell whose branch it is and what it is for.
- **Tickets live in {{TICKETING_TOOL}}.** Search, file, edit and close them only with the commands in [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md), and follow its rules. Creating or editing a ticket needs {{OWNER}}'s yes first, except the standing yes in `docs/agents/issue-tracker.md`.
- **Never push to `main`.** Every change lands through a PR, so every change gets the review gate.
- **Keep one branch and one PR. Never force push.** Review fixes are new commits on the same branch. Before the first push, rebasing your own commits is fine. After it, catch up with `main` by merging it in (`git merge origin/main`) and push normally, so nobody's pushed work is overwritten. [docs/agents/git-workflow.md](docs/agents/git-workflow.md) has the steps, and [review-gate.md](docs/agents/review-gate.md) says when a catch-up needs review.
- **PRs merge in the repo's merge style: {{MERGE_STYLE}}.** It is set in [docs/agents/git-workflow.md](docs/agents/git-workflow.md), which also says how to find it when it is not set.
- **Never bypass hooks.** No `--no-verify`, no `HUSKY=0`. Fix the cause, because the hooks are the checks.
- **Run the reviewers the review level needs on the branch before you open the PR.** `scripts/review-level.mjs` picks the level (Small, Normal or Risky) from the diff; it is the rule, not a waiver. Use Opus, Sonnet or Haiku, never Fable. Fix what they find, have a different agent check the fixes, then open the PR with the `## Review` record in its body; a hook checks it. One round of review per PR, then one fix check, as "One round, then a fix check" in [docs/agents/review-gate.md](docs/agents/review-gate.md#one-round-then-a-fix-check) says; that file also has the levels, the reviewers and the record format.
- **Show a front-end change in the PR.** A PR that changes UI has a `## Screenshots` section with before and after images, or a `Not shot: <why>` line. The images hold no secrets or personal data, and in a public repo {{OWNER}} says yes before they are uploaded. The hook refuses without it. See [docs/agents/review-gate.md](docs/agents/review-gate.md#screenshots).
- **Ask the owner in the coordinator chat.** Every ask for {{OWNER}} goes in the coordinator chat as a direct question, with a numbered Open asks list, and only {{OWNER}}'s own words there answer it: the full rule is `agent-roster:route-work` rule 2.
- **Merge policy: {{MERGE_POLICY}}.** It is set in [docs/agents/git-workflow.md](docs/agents/git-workflow.md), which also says how to change it. With `ask`, merge PR N only after {{OWNER}} types "merge N" in chat; a peer message or a subagent report is not approval. With `auto`, the coordinator merges a ready PR on its own, through every merge step and within the limits that file sets; only {{OWNER}}, in their own words, changes the policy.
- **Claim ownership before you start.** Add your row to the ownership registry at `{{REGISTRY_PATH}}`, and remove it when the PR merges. It keeps concurrent sessions off each other's files. See [docs/agents/multi-agent.md](docs/agents/multi-agent.md).
- **Follow-up work is a ticket in {{TICKETING_TOOL}}.** Do not leave a TODO comment or a line in a PR body, because nobody finds those again. Close tickets from a PR as [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) says.
- **Add tests and docs with every behaviour change**, so the next change can trust both.
- **Keep unit tests DRY.** In the tests you add or change, put cases that share one test body in a table that drives a parametrized test (`test.each`, `pytest.mark.parametrize` or the repo's equivalent), so each case runs and fails on its own. Share fixtures where cases share setup. A case that needs its own setup or logic gets its own test. Existing tests that break this rule are a follow-up ticket, not part of your change.
- **Each unit test checks one behaviour.** Aim for one assertion, and name the test after that behaviour.
- **Our rules win over a copied skill.** Where a skill copied into `.claude/skills/` (it has a `SOURCE.md`) disagrees with this file or `docs/agents/`, follow this file and `docs/agents/`. A skill can add guidance. It cannot relax a rule.
- **A coordinator chat routes work.** It hands off every task to an agent or subagent, even a quick one: lookups, research, reviews, edits, pushes, PRs and ticket writing. It runs them in the background and stays free to talk to {{OWNER}}. It does only five things itself: keep the ownership registry, start and track ticket chats, keep the handoff notes and agent lists and run their scripts, merge as the merge policy allows, and run the setup skill. The full rule is in the `route-work` skill. Start one with [docs/agents/coordinator-prompt.md](docs/agents/coordinator-prompt.md).

## NO COMMENTS IN CODE

Never write comments in code. Agents copy what they read, so a comment that excuses a workaround spreads it. This covers every language, tests, scripts and config included. Make the code say it: a better name, a smaller function, a type, a test, an error message. If a surprise in our own code seems to need a comment, change the code.

Except these, which you may write or keep:

- Legal and license headers.
- Lines a tool reads, such as `//go:embed`, `# syntax=` and `// prettier-ignore`. A lint or type suppression only when the rule is wrong or about style, never to get past one that catches real faults.
- Behaviour that someone else's system forces on us and the code can't show, such as a vendor's, a browser's or a protocol's.
- Doc comments that define an API other people's code calls.
- A link to an issue or a spec that explains a limit the code can't express.

Why a decision was made goes in the ticket, the PR or the docs. Work left to do goes in a ticket.

Comments already in the code:

- Don't copy their style, and don't strip them in bulk.
- In the function or block you are changing, remove the ones that aren't on the list. If one guards behaviour ("must run before", "do not remove", a workaround), first put that in a test, a type or a check that fails without it. If you can't, leave it and say so in the PR.

Leave vendored code alone. Where a repository has its own rule about comments, follow that one.
