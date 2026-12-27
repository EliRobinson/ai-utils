# Source

This folder is a copy of the `spec-driven-development` skill from Addy Osmani's `agent-skills` pack. It ships inside agent-roster, where any agent can load it with the `Skill` tool as `agent-roster:spec-driven-development`, but none is told to yet. `setup-agentic-workflow` also installs it in an app repo. Every file is copied byte for byte. Nothing is changed.

- Repo: https://github.com/addyosmani/agent-skills
- Path: `skills/spec-driven-development`
- Commit: `702dac3bb2282d8c88c003acb15070e21331cd08`
- License: MIT, copyright (c) 2025 Addy Osmani. The full text is in `LICENSE` next to this file, copied from the repo root `LICENSE` at the same commit.
- SHA-256 `SKILL.md`: `fe96f4a4bfe091f82572e8d89c218e02497a6cc0768aa2c1c178206e842ef054`
- SHA-256 `LICENSE`: `6f202f8bd568cd730dbb2b0d1f8e243bc74c2fa1f64dbce9b2c7ea08bd5c9fd7`

Each hash is the SHA-256 of the file here, which is also the SHA-256 of the same file upstream at the commit above.

## Not copied

The upstream pack has hooks, commands, agent personas and other skills. None of them is copied. This folder holds no hook, script or executable file. The upstream folder for this skill had none either, so nothing was left out.

Nothing wires this skill into an agent: no agent file names it. Claude can still load it on its own, because its description says when to use it, so the conflicts below matter now.

## Links and pointers that do not resolve

- `SKILL.md` names `skills/incremental-implementation/SKILL.md`, `skills/test-driven-development/SKILL.md` and `skills/context-engineering/SKILL.md`. None of them is copied, so those three paths do not exist here. It also names the `api-and-interface-design` skill, and the `/build` and `/build auto` commands, which are not copied.
- `SKILL.md` names `planning-and-task-breakdown`, which is copied in the same batch.
- It has no link to a file under `references/`.

## Known conflicts with our rules

Where this skill disagrees with `AGENTS.md` or `docs/agents/`, our rules win (see [ADR 0001](https://github.com/EliRobinson/ai-utils/blob/main/docs/adr/0001-six-phase-lifecycle.md) in the ai-utils repo; an app repo's own `AGENTS.md` and `docs/agents/` are the rules there). The skill can add guidance. It cannot relax a rule. None of its steps may merge a PR, force push, bypass a hook, or edit files from a read-only reviewer. These parts need care:

- **Where the spec lives.** It saves a root `SPEC.md`, `SPEC-<change>.md` files and a `spec/` folder. In this repo the ticket holds the spec (scope, out of scope, acceptance criteria), and a decision that must last goes in `docs/adr/`. Do not add a root `SPEC.md` unless the owner asks.
- **"STOP YOUR TURN IMMEDIATELY" after the spec.** A subagent cannot wait for approval. A builder never starts without the approved ticket. The ticket chat shows the spec to the owner and waits for the owner's own words.
- **Phase names.** The skill has its own phases. Our six phases are in [ADR 0001](https://github.com/EliRobinson/ai-utils/blob/main/docs/adr/0001-six-phase-lifecycle.md), and that ADR wins where they differ.
- **Plan and task output.** It says to follow `planning-and-task-breakdown`, so the same plan and task conflicts apply.

## Updating

Do not edit these files. `scripts/validate-plugins.py` in the ai-utils repo checks the SHA-256 of every file listed above, and checks that no other file sits in this folder. The hashes catch accidental edits only, because they live in the same repo as the files. To move to a newer upstream commit:

1. Read the upstream diff for this path between the commit above and the new one.
2. Copy every listed file again, byte for byte, and copy the repo root `LICENSE` from the new commit.
3. Update the commit and every SHA-256 above (`shasum -a 256`). If the copyright line in `LICENSE` changed, update the license check in `scripts/validate-plugins.py` too. Add a CHANGELOG entry.
