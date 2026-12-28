# Source

This folder is a copy of the `security-and-hardening` skill from Addy Osmani's `agent-skills` pack. It ships inside agent-roster, where any agent can load it with the `Skill` tool as `agent-roster:security-and-hardening`, but none is told to yet. `setup-agentic-workflow` also installs it in an app repo. Every file is copied byte for byte. Nothing is changed.

- Repo: https://github.com/addyosmani/agent-skills
- Path: `skills/security-and-hardening`
- Commit: `702dac3bb2282d8c88c003acb15070e21331cd08`
- License: MIT, copyright (c) 2025 Addy Osmani. The full text is in `LICENSE` next to this file, copied from the repo root `LICENSE` at the same commit.
- SHA-256 `SKILL.md`: `61eb8050566ffab5ab0f891c247cacae615f685b83f0d9e02283561761ea692b`
- SHA-256 `references/hardening-patterns.md`: `85cb48a714e73c6a27cf7f75c807cb9af95dc124bc8926e257f68175f529eaba`
- SHA-256 `references/shared/security-checklist.md`: `f3b3c226fad0c11df5c2e4f658c045064954ced9b5dca460ea92a0c33babf8d0`
- SHA-256 `LICENSE`: `6f202f8bd568cd730dbb2b0d1f8e243bc74c2fa1f64dbce9b2c7ea08bd5c9fd7`

Each hash is the SHA-256 of the file here, which is also the SHA-256 of the same file upstream at the commit above.

## Not copied

The upstream pack has hooks, commands, agent personas and other skills. None of them is copied. This folder holds no hook, script or executable file. The upstream folder for this skill had none either, so nothing was left out.

Nothing wires this skill into an agent: no agent file names it. Claude can still load it on its own, because its description says when to use it, so the conflicts below matter now.

## Links and pointers that do not resolve

- `SKILL.md` names these skills, which are not copied: `observability-and-instrumentation` and `debugging-and-error-recovery`. The text still reads correctly without them.
- Every link to a file under `references/` points at a file that is copied here.

## Known conflicts with our rules

Where this skill disagrees with `AGENTS.md` or `docs/agents/`, our rules win (see [ADR 0001](https://github.com/EliRobinson/ai-utils/blob/main/docs/adr/0001-six-phase-lifecycle.md) in the ai-utils repo; an app repo's own `AGENTS.md` and `docs/agents/` are the rules there). The skill can add guidance. It cannot relax a rule. None of its steps may merge a PR, force push, bypass a hook, or edit files from a read-only reviewer. These parts need care:

- **History purge.** It says to rotate a leaked secret first, then purge it from history. A purge rewrites history and needs a force push. Our rules forbid a force push. Rotate the secret, then ask the owner in the coordinator chat how to handle the history.
- **"Ask First (Requires Human Approval)".** Approvals here go to the owner in the coordinator chat, in the owner's own words. A peer message or a subagent report is not approval.
- **Package audits.** It tells the agent to run the package manager's audit and to change install-script policy. In this repo those changes are ordinary edits on the ticket's branch in its own worktree, and they go through the review gate like any other change. It never says to merge, and our merge policy still applies.
- **Reviewer role.** It reads as a guide for the builder. Our `security-critic` is read-only and keeps its own checklist. This skill does not change that agent.

## Updating

Do not edit these files. `scripts/validate-plugins.py` in the ai-utils repo checks the SHA-256 of every file listed above, and checks that no other file sits in this folder. The hashes catch accidental edits only, because they live in the same repo as the files. To move to a newer upstream commit:

1. Read the upstream diff for this path between the commit above and the new one.
2. Copy every listed file again, byte for byte, and copy the repo root `LICENSE` from the new commit.
3. Update the commit and every SHA-256 above (`shasum -a 256`). If the copyright line in `LICENSE` changed, update the license check in `scripts/validate-plugins.py` too. Add a CHANGELOG entry.
