# clean-up

A manual-only `/clean-up` skill. It removes old git branches and worktrees that are fully merged, and keeps everything else.

## Use

Type `/clean-up` in a repo, from a linked worktree (a repo hook may refuse removals in the main checkout). If the menu shows it as `/clean-up:clean-up`, use that. Claude never starts it on its own (`disable-model-invocation: true`).

It then:

1. Looks at every local branch and worktree.
2. Shows you a count and three lists: what it will remove, what needs your say, and what it keeps. Each row has a reason.
3. Waits for your typed yes. It removes nothing before that. If you change the list, it asks again.
4. Removes the approved items one at a time, then reports.

## Safety rules

- Never force. It runs `git branch -d` only, never `-D`, and `git worktree remove` without `--force`. It never runs `rm`, `git clean`, `git reset`, `git update-ref` or `git worktree prune`.
- Each git command runs alone, with single-quoted names.
- It removes an item only when all of its work is merged: an ancestor of the default branch, or a `MERGED` PR into the default branch with no commit the PR lacks. That is how a squash merge counts. A branch that is only pushed is unmerged, so it stays.
- A squash-merged branch with no worktree stays too. `git branch -d` cannot confirm it, and the skill never forces. It tells you to delete it by hand.
- It keeps anything paused, on hold, unmerged, locked, open in a PR, or with uncommitted, untracked or ignored files (a local `.env` is one). It lists those for you.
- It keeps any worktree another agent or session owns. It reads the ownership registry (`docs/agents/multi-agent.md` describes it) when the file exists. A worktree with no registry row is "unproven": it goes under "Needs your say", and you name it in your yes to include it.
- It never deletes a remote branch. It lists leftovers for you.
- If a hook or permission rule refuses a command, it stops, reports what it did, and tells you.

## Other cleanup tools

The `agent-roster` coordinator has "Cleanup after a merge" (`docs/agents/coordinator-prompt.md`) and `scripts/cleanup-check.mjs`. They clean up one named PR's branch and worktree after its merge. This skill follows the same delete steps (detach at the merged commit, unset the upstream, `branch -d`, `worktree remove`), but sweeps the whole repo, only when you type it, and only after you approve the list. Tests keep its list of allowed cache folders and its delete steps the same as that script's.

If you also have the `clean-up-branches` plugin, the two do not interact. Use `/clean-up` when you want the rules above, the shown list and the typed yes.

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
