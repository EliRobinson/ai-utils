# Source

This folder is a copy of the `planning-and-task-breakdown` skill from Addy Osmani's `agent-skills` pack. It ships inside agent-roster, where any agent can load it with the `Skill` tool as `agent-roster:planning-and-task-breakdown`, but none is told to yet. `setup-agentic-workflow` also installs it in an app repo. Every file is copied byte for byte. Nothing is changed.

- Repo: https://github.com/addyosmani/agent-skills
- Path: `skills/planning-and-task-breakdown`
- Commit: `702dac3bb2282d8c88c003acb15070e21331cd08`
- License: MIT, copyright (c) 2025 Addy Osmani. The full text is in `LICENSE` next to this file, copied from the repo root `LICENSE` at the same commit.
- SHA-256 `SKILL.md`: `79a81f25f4e32ad94fb654e6fa85f63cc69455f1ff2edc8704647d4e0d6c23e1`
- SHA-256 `references/shared/definition-of-done.md`: `d1c75d2ae65d2c7a9cd01f93fa8de63e00e75f2fe5d08be224d576157054dcee`
- SHA-256 `LICENSE`: `6f202f8bd568cd730dbb2b0d1f8e243bc74c2fa1f64dbce9b2c7ea08bd5c9fd7`

Each hash is the SHA-256 of the file here, which is also the SHA-256 of the same file upstream at the commit above.

## Not copied

The upstream pack has hooks, commands, agent personas and other skills. None of them is copied. This folder holds no hook, script or executable file. The upstream folder for this skill had none either, so nothing was left out.

Nothing wires this skill into an agent: no agent file names it. Claude can still load it on its own, because its description says when to use it, so the conflicts below matter now.

## Links and pointers that do not resolve

- `SKILL.md` names the `/build` command, which is not copied. It also says downstream tools expect `tasks/todo.md`. No tool in this repo does.
- `references/shared/definition-of-done.md` names these skills, which are not copied: `code-review-and-quality`, `code-simplification`, `incremental-implementation`, `observability-and-instrumentation` and `shipping-and-launch`. It also names `documentation-and-adrs` and `security-and-hardening`, which are copied in this batch.
- Every link to a file under `references/` points at a file that is copied here.

## Known conflicts with our rules

Where this skill disagrees with `AGENTS.md` or `docs/agents/`, our rules win (see [ADR 0001](https://github.com/EliRobinson/ai-utils/blob/main/docs/adr/0001-six-phase-lifecycle.md) in the ai-utils repo; an app repo's own `AGENTS.md` and `docs/agents/` are the rules there). The skill can add guidance. It cannot relax a rule. None of its steps may merge a PR, force push, bypass a hook, or edit files from a read-only reviewer. These parts need care:

- **Plan and task files.** It writes `tasks/plan.md` and `tasks/todo.md`. Our plan is a file named `<ticket>-plan.md` in the status folder (see `plan-note.md` in `setup-agentic-workflow`), and our tasks are tickets in the configured ticketing tool. The skill allows an external tracker, but it creates one tracker item per task. Our rules need the owner's yes before a ticket is created or edited, and only `ticket-writer` and `pr-finisher` file tickets. Do not create a `tasks/` folder, and do not file tickets from the plan on your own.
- **Overwriting plans.** It says to stop and ask before replacing an unfinished plan. That fits our one-item-one-worktree rule. The question goes to the owner in the coordinator chat.
- **"The human has reviewed and approved the plan".** Approval is the owner's own words in the coordinator chat. For Normal and Risky work the `spec-critic` also checks the plan.
- **Follow-up work.** Our rule is a ticket, never a TODO line.

## Updating

Do not edit these files. `scripts/validate-plugins.py` in the ai-utils repo checks the SHA-256 of every file listed above, and checks that no other file sits in this folder. The hashes catch accidental edits only, because they live in the same repo as the files. To move to a newer upstream commit:

1. Read the upstream diff for this path between the commit above and the new one.
2. Copy every listed file again, byte for byte, and copy the repo root `LICENSE` from the new commit.
3. Update the commit and every SHA-256 above (`shasum -a 256`). If the copyright line in `LICENSE` changed, update the license check in `scripts/validate-plugins.py` too. Add a CHANGELOG entry.
