# Git workflow

## Your own worktree

Several agents work against one clone at once. Each one works in its own linked worktree, never in the shared main checkout and never in another agent's worktree.

```bash
git fetch origin
git worktree add ../<repo>-<task> -b <username>/<ticket>/<short-description> origin/main
cd ../<repo>-<task>
```

- Name the branch as `AGENTS.md` says: `<username>/<ticket>/<short-description>`.
- An agent started with the Agent tool's `isolation: "worktree"` gets a branch with a made-up name. Rename it before the first commit: `git branch -m <username>/<ticket>/<short-description>`. If that name already exists, stop and report it; never use `-M`. Report the branch name you used.

- Fetch first, or you branch off a stale `main`.
- Commit early. Uncommitted work in a worktree has no protection.
- Never touch a worktree you did not create. You cannot tell an idle one from one whose owner is mid-edit.
- `cd` does not last between tool calls. Use absolute paths or `git -C <worktree>`.

## The main-checkout hook

`scripts/guard-main-checkout-hook.mjs` runs before every Bash call (wired in `.claude/settings.json`). It refuses git commands that change the working tree or a local ref when they would run in this repo's main checkout: `add`, `commit`, `checkout`, `reset`, `rebase`, `stash`, `worktree remove` and the like.

- Reads still work: `status`, `log`, `diff`, `show`, `fetch`, `stash list`, `worktree add`.
- To run one command in the main checkout anyway, prefix it: `ALLOW_MAIN_CHECKOUT_WRITE=1 git worktree remove ../<repo>-<task>`. Say in your next message that you used it, and why. An exported variable does not count.
- It is a guard against accidents, not a security boundary. It reads `eval '...'` and `sh -c '...'` scripts, and follows a `cd` inside a literal `eval`. It allows what it cannot read: a directory built at run time, a `cd` it cannot follow, a command it cannot parse, and its own crash.
- Check it with `node scripts/check-agent-hooks.mjs`.

## Branches and PRs

- One item has one editing agent at a time: one worktree, one branch, one PR.
- Branch off `origin/main`. Never push to `main`.
- Keep the same branch and the same PR until it merges. Review fixes are new commits on that branch. Never open a second branch or PR for the same item.
- Before your first push, you may rebase your own local commits onto `origin/main`.
- Never force push, and never rewrite commits you have pushed. If `main` moves after you pushed, catch up on the same branch: `git fetch origin && git merge origin/main`, resolve any conflicts in the merge commit, run the checks, and push normally.
- Once the PR exists, `gh pr update-branch <N>` does the same merge on GitHub. Never add `--rebase`: it rewrites the pushed branch. There is nothing to push afterwards. Before your next commit, run `git pull --ff-only origin <branch>` in your worktree, or that push is refused. If it cannot fast-forward because you have commits you have not pushed, run `git merge origin/<branch>` and push normally. If `gh pr update-branch` reports conflicts, catch up with `git merge origin/main` as above.
- [review-gate.md](review-gate.md) says when a catch-up needs review.
- Review before you open the PR, drafts included: see [review-gate.md](review-gate.md).
- Only the coordinator merges, and only as the merge policy below allows. It follows the merge steps in [coordinator-prompt.md](coordinator-prompt.md#merging): up to date with `main`, review record complete, test gate and CI passed on the exact head, merge lock, then `gh pr merge N --<style> --match-head-commit <sha>` in the merge style below.
- After the merge the coordinator deletes the branch and removes the worktree, as the "Cleanup after a merge" section of [coordinator-prompt.md](coordinator-prompt.md#cleanup-after-a-merge) says.

## Staging and the push check

Stage only the files you mean to change, by name. A broad add (`git add -A`) can be right in a generated sweep, but still check the file list.

Before every push, check that `git config --get-all remote.origin.fetch` prints only `+refs/heads/*:refs/remotes/origin/*` and that `git remote get-url --push --all origin` prints one URL, the repo you fetch from. Quote no URL in a report. Never change these settings yourself: report which one differs, and the coordinator asks the owner to fix it (a single-branch clone, extra fetch settings or a second push URL may be deliberate). Then run these in your worktree and check every file under every commit:

```bash
git fetch --prune origin
git --no-replace-objects log --remerge-diff --root --no-relative --ignore-submodules=none --name-status --no-renames --oneline HEAD --not --remotes=origin
```

Then push only the current branch, with `git push --no-follow-tags --recurse-submodules=no origin HEAD:refs/heads/<branch>`. `<branch>` is the output of `git branch --show-current`. The extra flags keep tags and submodule commits out of the push.

- It needs Git 2.36 or later. If the fetch fails, run it once more (parallel worktrees can collide on a ref lock); a retry is not a failed fix. If a command fails or prints a warning (such as a skipped octopus merge), or a setting differs, do not push; stop and report it.
- It lists every commit that is not on `origin` yet, so it works on a first push with no upstream branch and on every later push. `git show --stat` covers only one commit. `git diff origin/main...HEAD` misses a file that one commit adds and a later one removes, and the push still publishes that file.
- A commit that is already on another `origin` branch is left out. A branch deleted on `origin` lists its commits again. Never use the list to decide what to rewrite.
- After `git merge origin/main`, it leaves out `main`'s own commits. The merge commit lists the files that differ from what Git merges on its own, such as a resolved conflict. A clean merge lists none. For a conflicted merge, also read `git diff --name-status --no-renames origin/main...HEAD`.
- `--prune` matters: a stale copy of a branch deleted on GitHub would hide the commits it shares with yours.
- If the output is cut off, read the rest before you push. The list shows file names, not contents: also look for secrets in the changes, and never quote one in a report.
- If it lists a file you did not mean to push, do not push: deleting the file in a later commit still publishes it. You may rewrite only a commit you made in this run and have not pushed since, and only the last one, and not a merge. Take the file out with `git restore --staged --source=HEAD^ -- <file>`, then `git commit --amend --no-edit`. This works for a new file and for a changed one, and keeps your copy on disk. Stop if the commit has no parent or would be empty. Never rewrite a pushed commit or a merge, and use no interactive git. This is the one rewrite allowed after a first push. Then run the whole push check again and rerun the checks. If you are unsure or cannot fix it, stop and report it.

## Merge style

- **Merge style:** `squash`

This line is the repo's merge style, the way it merges a PR: `merge` (a merge commit), `squash` or `rebase`. It is the `--<style>` flag of `gh pr merge`, and the setup skill writes it.

`squash` is the default for new repos. A branch that caught up by merging `main` in has merge commits, and GitHub can refuse to rebase-merge it. A squash merge lands one linear commit per PR.

If the line is missing or not one of the three, find the style with the steps below. Never pick a default yourself; ask the owner when the steps give no answer.

1. Check what the GitHub repo allows: `gh repo view --json mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed`.
2. If only one is allowed, use it.
3. If more than one is allowed, ask the owner which one.

## Merge policy

- **Merge policy:** `ask`

This line says who decides that a PR merges: `ask` or `auto`. The setup skill writes it, and the `AGENTS.md` merge bullet names the same value. This section is the full rule; other files point here.

- `ask` (the default): the coordinator merges PR N only after the owner types "merge N" in chat. It asks for that in chat, never on the Asks board: the board cannot merge, and a click there is not approval.
- `auto`: the coordinator merges a ready PR on its own, through every one of its merge steps: up to date with `main`, review record complete, test gate and CI passed on the exact head sha, merge lock, `--match-head-commit`. It never forces and never bypasses a hook. It tells the owner the head sha after each merge.

**How the coordinator reads it.** Before each merge it runs `git fetch origin` and reads this line and the `AGENTS.md` bullet as they are on `origin/main` (`git show origin/main:docs/agents/git-workflow.md` and `git show origin/main:AGENTS.md`; if either prints only a path, that file is a symlink, so read the path it names the same way). It never reads them from a working tree or a PR's branch, so a local edit or the PR being merged cannot change the policy. The policy is `auto` only when each file has exactly one policy line and both say `auto`. Anything else is `ask`: no line, two lines, another value, or the two files disagreeing. Needing both files is deliberate: one stray edit cannot turn `auto` on.

**What `auto` never covers.** Even under `auto`, the coordinator asks for "merge N" in chat, as under `ask`, and says in a few words why (for example "it changes workflow files"), for:

- a PR that changes the workflow or its checks. The coordinator lists the files with `git diff --name-only --no-renames origin/main...<sha>`, on the exact head sha it tests and merges, so both sides of a rename show. These are:
  - any file under `.claude/`, `.github/` or `docs/agents/`, `AGENTS.md`, `CLAUDE.md`, or a hook script (`scripts/*hook*`);
  - git hook config: `.husky/`, `.githooks/`, `.pre-commit-config.yaml`, `lefthook.yml`;
  - the test gate: the files that define the test gate command in the coordinator prompt (such as the `package.json` scripts or the test runner's config);
  - the target of any of these paths that is a symlink on `origin/main`.

  So a PR that changes the merge policy always waits for the owner. If the file list cannot be read, the PR is not covered;
- a PR its own agents did not open: it has no row in the ownership registry, or `gh pr view N --json isCrossRepository,author` shows a fork or an author other than the owner's `gh` login;
- a draft PR, and a PR on hold. When the owner says "hold N" in chat, the coordinator writes `hold` in that PR's registry row, so a new coordinator chat sees it too. The hold ends when the owner types "merge N".

**Auto mode and the permission rule.** Claude Code's auto mode classifier blocks a merge no human has approved (its "Merge Without Review" rule), and an agent's review record does not count as a human. So under `auto` the owner adds a permission rule themselves, in the main checkout's `.claude/settings.local.json`. No agent edits settings for them. Add these entries to the `allow` and `deny` lists there, creating the file if it is missing; do not replace what is already in it. Use `owner/name` for this repo:

```json
{
  "permissions": {
    "allow": ["Bash(gh pr merge * --match-head-commit * -R owner/name)"],
    "deny": ["Bash(gh pr merge *--admin*)", "Bash(gh pr merge *--auto*)"]
  }
}
```

The allow rule fits only this repo's merge command with the tested head named. It does not limit which agent runs it, so only the coordinator ever runs `gh pr merge`. The deny rules keep `--admin` (see "Branch protection is never bypassed" below) and `--auto` (which merges later, after the checks) blocked; they are worth adding under `ask` too. Do not put the allow rule in `~/.claude/settings.json`: it would also lift the classifier's check in every repo on `ask`. The review gate hook still runs before every merge. If `autoMode.classifyAllShell` is `true`, auto mode ignores the allow rule. These are facts about Claude Code as of agent-roster 1.12.0; if auto mode behaves differently, check Claude Code's permissions documentation.

**When auto mode blocks a merge.** The coordinator stops and tells the owner in chat, in one message: the PR, the rule above, and that the entries go in the main checkout's `.claude/settings.local.json`. The owner either adds them and says "retry N", or types "merge N" to approve that one PR. Either way the coordinator starts the merge steps again from step 1 on the current head. It never edits settings and never retries the merge another way.

**To change the policy,** the owner asks a coordinator in their own words. The `setup-agentic-workflow` skill's "Change the merge policy" section does it. When the policy goes back to `ask`, the owner removes the allow rule above (the deny rules can stay). A coordinator started from the agent-roster 1.12.0 prompt or later reads the policy before each merge, so the change applies from the next merge without a restart. An older coordinator chat does not read it: start a new one.

## What is enforced, and what is a rule

Two hooks check commands: the main-checkout guard above and the [review gate](review-gate.md). GitHub enforces "no push to `main`" and the merge style if the repo has the `main` ruleset. Everything else here is a rule that agents follow, with no hook behind it: no force push, one branch and one PR per item, and the one below.

## Hooks are never bypassed

Never run `git commit --no-verify`, `git push --no-verify` or `HUSKY=0`. If a hook fails, fix the cause. If the cause is outside your change, stop and report it.

## Branch protection is never bypassed

- Never use `gh pr merge --admin`, and never merge through the REST API (`gh api -X PUT .../pulls/N/merge`). Both skip the branch protection check that a plain `gh pr merge` makes. If checks fail or a branch rule blocks a merge, stop and ask the owner what to do, and say what blocks it. The owner can fix the check or the rule, or merge the PR themselves on GitHub.
- Never change a branch, its protection, a ruleset or the repository's settings through the GitHub API. Push and delete branches with git from your worktree (`git push origin --delete <branch>`). Protection, rulesets and repository settings are the owner's.
- Do not set gh aliases, or git aliases that run shell commands (`!...`). Write every gh command out in full.
- `gh repo edit`, `rename`, `delete`, `archive` and `unarchive` change or remove the repository. Run them only when the owner asked for that change. If the prompt for one is denied or cannot be shown, stop and ask the owner; do not run it another way.

The review gate hook refuses the merges, API writes and aliases above, and asks the user before the `gh repo` commands. The exact forms are in [review-gate.md](review-gate.md#the-hook).
