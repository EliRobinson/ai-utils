# clean-up

A manual-only `/clean-up` skill. It removes old git branches and worktrees that are fully merged, and keeps everything else.

## Use

Type `/clean-up` in a repo. If the menu shows it as `/clean-up:clean-up`, use that. Claude never starts it on its own: the skill sets `disable-model-invocation: true`, so its description is not even in Claude's context.

It then:

1. Looks at every local branch and worktree.
2. Shows you two lists: what it will remove and what it keeps, with the reason and proof for each.
3. Waits for your typed yes. It removes nothing before that.
4. Removes the approved items one at a time, then reports.

## Safety rules

- Never force. It runs `git branch -d` only, never `-D`, and `git worktree remove` without `--force`. It never runs `rm`, `git clean`, `git reset` or `git worktree prune`.
- Each git command runs alone, with single-quoted names.
- It removes an item only when all of its work is merged: an ancestor of the default branch, or a `MERGED` PR with no commit the PR lacks (so squash merges count). A branch that is only pushed is unmerged, so it stays.
- It keeps anything paused, on hold, unmerged, locked, open in a PR, or with uncommitted, untracked (a local `.env` too) or ignored files. It lists those for you.
- It keeps any worktree another agent or session owns. In a repo whose `docs/agents/multi-agent.md` describes an ownership registry, it reads the registry.
- It never deletes a remote branch. It lists leftovers for you.
- If a hook or permission rule refuses a command, it stops and tells you.

## How it differs from other cleanup tools

The `agent-roster` coordinator already has "Cleanup after a merge" (`docs/agents/coordinator-prompt.md`) and `scripts/cleanup-check.mjs`. They clean up one named PR's branch and worktree after a merge. This skill reuses those delete steps (detach at the merged commit, unset the upstream, `branch -d`, `worktree remove`) but sweeps the whole repo, only when you type it, and only after you approve the list.

A separate `clean-up-branches` plugin may be installed on your machine. This skill is independent of it: it does not call it, and it is not a copy of it. Check that plugin's own description for what it does. This one is the choice when you want the safety rules above, the shown list and the typed yes.

## Install

```
/plugin marketplace add EliRobinson/ai-utils
```

```
/plugin install clean-up@ai-utils
```

## Tests

```
python3 -m unittest discover -s plugins/clean-up/skills/clean-up/scripts/tests -p 'test_*.py'
```

They check that the skill is manual-only, that it shows no forced, chained or remote-deleting git command, and that the firm rules and the wait for a yes stay in place. `python3 scripts/validate-plugins.py` runs them.
