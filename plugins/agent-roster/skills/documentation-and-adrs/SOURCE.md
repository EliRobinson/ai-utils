# Source

This folder is a copy of the `documentation-and-adrs` skill from Addy Osmani's `agent-skills` pack. It ships inside agent-roster, where any agent can load it with the `Skill` tool as `agent-roster:documentation-and-adrs`, but none is told to yet. `setup-agentic-workflow` also installs it in an app repo. Every file is copied byte for byte. Nothing is changed.

- Repo: https://github.com/addyosmani/agent-skills
- Path: `skills/documentation-and-adrs`
- Commit: `702dac3bb2282d8c88c003acb15070e21331cd08`
- License: MIT, copyright (c) 2025 Addy Osmani. The full text is in `LICENSE` next to this file, copied from the repo root `LICENSE` at the same commit.
- SHA-256 `SKILL.md`: `e346deb22a9aa12f1983663a8c36b463f6a3ab4281d9005f3a03f86b99e5cad9`
- SHA-256 `LICENSE`: `6f202f8bd568cd730dbb2b0d1f8e243bc74c2fa1f64dbce9b2c7ea08bd5c9fd7`

Each hash is the SHA-256 of the file here, which is also the SHA-256 of the same file upstream at the commit above.

## Not copied

The upstream pack has hooks, commands, agent personas and other skills. None of them is copied. This folder holds no hook, script or executable file. The upstream folder for this skill had none either, so nothing was left out.

Nothing wires this skill into an agent: no agent file names it. Claude can still load it on its own, because its description says when to use it, so the conflicts below matter now.

## Links and pointers that do not resolve

- `SKILL.md` has no link to a file under `references/`, and no pointer to a skill or command that is not copied.

## Known conflicts with our rules

Where this skill disagrees with `AGENTS.md` or `docs/agents/`, our rules win (see [ADR 0001](https://github.com/EliRobinson/ai-utils/blob/main/docs/adr/0001-six-phase-lifecycle.md) in the ai-utils repo; an app repo's own `AGENTS.md` and `docs/agents/` are the rules there). The skill can add guidance. It cannot relax a rule. None of its steps may merge a PR, force push, bypass a hook, or edit files from a read-only reviewer. These parts need care:

- **Where ADRs live.** The default is `docs/decisions/` with names like `ADR-001`. The skill says to match an existing convention first. This repo's convention is `docs/adr/0001-title.md`, so use that.
- **Changelog.** It describes a user-facing changelog. In this repo each plugin keeps its own `CHANGELOG.md` in its own format and its version in `plugin.json`. Follow the plugin's file.
- **Drift check.** The shell snippet only reads git history. It writes nothing. Run it in the ticket's own worktree, never in the main checkout.
- **Prose edits.** Our rule for text we write is plain short words with no em-dashes. That applies to our own text, not to these copied files.
- **Code comments.** It says to comment the why and to document gotchas in comments. Our rule is no comments in code, except the short list in `AGENTS.md`. A repo's own rule about comments wins. Put the why in the ticket, the PR or the docs.

## Updating

Do not edit these files. `scripts/validate-plugins.py` in the ai-utils repo checks the SHA-256 of every file listed above, and checks that no other file sits in this folder. The hashes catch accidental edits only, because they live in the same repo as the files. To move to a newer upstream commit:

1. Read the upstream diff for this path between the commit above and the new one.
2. Copy every listed file again, byte for byte, and copy the repo root `LICENSE` from the new commit.
3. Update the commit and every SHA-256 above (`shasum -a 256`). If the copyright line in `LICENSE` changed, update the license check in `scripts/validate-plugins.py` too. Add a CHANGELOG entry.
