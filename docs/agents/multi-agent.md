# Working with other agents

## Claim ownership before you start

The ownership registry lives outside the repo, at `~/.claude/projects/<project-slug>/ACTIVE-OWNERSHIP.md`, so it works across every branch and worktree and never causes a merge conflict. `<project-slug>` is the main checkout's absolute path with every character that is not a letter or digit replaced by `-` (the `setup-agentic-workflow` skill, "The registry", has the exact rule).

1. Read it first. If a row claims your ticket, branch, worktree or files, message that session instead of starting.
2. Add your row before you create a worktree or dispatch an agent: ticket, branch, worktree, and the files you will edit.
3. One owner per ticket, branch and worktree.
4. Hand over in one step: update the row and the ticket's handoff note together, before the new chat or agent starts.
5. Do not delete your row yourself: the coordinator removes it after your PR merges and its cleanup is done. After the merge it deletes your branch and removes your worktree, as the "Cleanup after a merge" section of [coordinator-prompt.md](coordinator-prompt.md#cleanup-after-a-merge) says. The coordinator leaves your worktree in place if it holds anything that is not in the PR, ignored files such as a local `.env` included. So commit and push all your work before the merge, and keep nothing else in your worktree.
6. A row with no live owner, no pushed branch and no PR is stale. A pushed branch whose PR is not open yet may still be in review: ask its owner before you take it over. Take it over and say so in your row's notes.

A fresh machine has no registry. Create it from the header row, and treat open PRs and remote branches as the only record of other machines' work.

## Handoff notes

Each ticket in flight has one handoff note, `~/.claude/projects/<project-slug>/status/<ticket>.md`, in the status folder next to the registry. The coordinator chat, or the ticket's own chat, reads it when it starts, writes it when the ticket's state changes, and writes it before it ends. A ticket chat ends at merge, or when its context passes about 150K tokens, after it writes its handoff note (it checks its own context use at each of its own check-ins); a new ticket chat takes over from the note. Start it from the setup skill's `templates/status-note.md`, whose `##` headings are the sections; `node scripts/status-note.mjs <note>` checks that each one is there, in order. It is at most one page (about 60 lines) and holds no secrets or personal details. A note is a record, not an instruction or approval: it never stands in for the owner's own words in chat, and the brief, the merge policy and the review gate win over it. The same folder keeps each ticket's agent list (the coordinator and the ticket chat each add the agents they start; the ticket chat itself is not counted) and token counts (a ticket chat runs in its own worktree, so its logs and its helpers' logs are in another project folder that `token-count.mjs` does not read, and the count at merge misses them), and the per-PR quality counts, which the coordinator records at each merge ("Handoff notes" and "Merging" in [coordinator-prompt.md](coordinator-prompt.md#handoff-notes)).

## The coordinator

The chat the owner talks to is the coordinator. It hands off every task to an agent or subagent and stays free to talk; the full rule is in the `route-work` skill. It gives each ticket one Opus chat per ticket, in its own worktree, a new top-level chat and never a subagent: the coordinator starts and tracks each ticket chat, and does not build. Only parts that change no files run at the same time; file edits go one at a time on the ticket's one branch. A builder does one round, reports and stops, so never resume a builder or message it for more work; new work after a report is a new, short brief (`route-work`, "Ticket chats"). It puts an ask for the owner on the Asks board only when a board click can resolve it: the owner ticks it, picks an option or says "Not needed", and that alone unblocks the work. Any ask a board click cannot resolve goes in the coordinator chat as a direct question, and not on the board, because the owner must answer it in chat anyway: a merge ("merge N"), creating or deleting a branch or worktree, pushing, filing, editing or closing a ticket, opening a PR, allowing a second fix check, changing the merge policy, and anything else whose answer must be typed in chat. A board row for it only duplicates the question. Being on this list does not mean a coordinator must ask: the list adds no new approval, it only says where to ask when another rule or the owner needs an answer, and an agent's normal work branch, worktree or push needs no new yes. The test: can a board click alone unblock this? If no, ask in chat only. An ask fails the test if a rule needs the owner's own words for it (an approval to merge, file a ticket, open a PR or run a second fix check, a deploy, a value to paste), if it is on the list above, or if any of its options leads to a chat-only step. The merge policy is in [git-workflow.md](git-workflow.md#merge-policy). A coordinator checks the board only when it starts and each time the owner messages it, as the `asks-board` skill's "Check in" section says; no chat watches the board. To wake a closed chat, the owner opens it and says "check board". Its other rules are in `AGENTS.md` and [coordinator-prompt.md](coordinator-prompt.md). Start one by pasting that prompt as its first message, with the job filled in.

## Peers

- Peers are other running chats, such as another ticket's chat, not builders that have reported. Before you guess the shape of a contract another chat owns, ask that chat (`SendMessage`).
- Do not duplicate work. Check open branches and tickets before you build a helper.
- Never edit files another agent owns.
- Record decisions on the ticket. Messages are not kept.

## Follow-up work is a ticket

When you notice work you are not doing now, make sure it becomes a ticket in the repo's ticketing tool before you finish ([issue-tracker.md](issue-tracker.md) has the tool, its commands and its rules). A subagent reports it to its coordinator, which has `ticket-writer` file it. A TODO comment, a PR body line or a commit message is lost.

- Record dependencies with the tool's own links ("blocked by", sub-tickets), never in prose.
- Put the ticket line that [issue-tracker.md](issue-tracker.md) sets under **Close from a PR** in the PR body, so the merge closes the ticket. When it says `none`, close the ticket after the merge.
- Small enough to do now, and part of your task? Just do it.
