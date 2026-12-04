# Changelog

## 0.1.1

Tests only. The skill is unchanged, so you can skip this upgrade.

**Upgrade steps:**

1. Run `claude plugin marketplace update ai-utils`.
2. Run `claude plugin update clean-up@ai-utils`.
3. Restart Claude Code.

**Changes:**

- **Tests now check that the delete steps match `cleanup-check.mjs`** (#93). They fail if the skill's "4. Remove" steps (detach, unset the upstream, `branch -d`, `worktree remove`) differ from the script's local delete steps or run in another order. They also fail if the skill deletes a remote branch.

## 0.1.0

**Upgrade steps:**

1. Run `claude plugin marketplace update ai-utils`.
2. Run `claude plugin install clean-up@ai-utils`.
3. Restart Claude Code.

**Changes:**

- **New `/clean-up` skill** (#89). It runs only when you type it (`disable-model-invocation: true`). It lists local branches and worktrees, shows what it will remove and what it keeps with a reason for each, and waits for your typed yes.
- **It never forces.** It removes merged work one command at a time, with `git branch -d` and `git worktree remove`. No `rm`, no remote branch delete.
- **It keeps what is not clearly merged:** unmerged, paused, on hold, locked, dirty, untracked or ignored work, and any worktree another agent owns or nobody proves is yours. It follows the delete steps of the coordinator's "Cleanup after a merge".
- `scripts/tests/` checks the skill's text: manual-only, no forced or chained command, the firm rules, the yes before any removal, and the cache list matching `cleanup-check.mjs`. `scripts/validate-plugins.py` runs it.
