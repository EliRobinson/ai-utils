# Changelog

## 0.1.0

**Upgrade steps:**

1. New plugin. `claude plugin marketplace update ai-utils`, then `claude plugin install clean-up@ai-utils`, then restart Claude Code.

**Changes:**

- **New `/clean-up` skill** (#89). It runs only when you type it (`disable-model-invocation: true`). It lists local branches and worktrees, shows what it will remove and what it keeps with the proof for each, waits for your typed yes, then removes only fully merged work, one command at a time, with `git branch -d` and `git worktree remove`. Never force, never `rm`, never a remote branch. It keeps anything unmerged, paused, on hold, locked, dirty, untracked or ignored, and any worktree another agent owns (it reads the ownership registry when the repo has one). It reuses the delete steps of the coordinator's "Cleanup after a merge".
- `scripts/tests/` checks the skill's text: manual-only, no forced or chained command, the firm rules, and the yes before any removal. `scripts/validate-plugins.py` runs it.
