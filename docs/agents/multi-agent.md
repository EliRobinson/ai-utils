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

Each ticket in flight has one handoff note, `~/.claude/projects/<project-slug>/status/<ticket>.md`, in the status folder next to the registry. The coordinator chat, or the ticket's own chat, reads it when it starts, writes it when the ticket's state changes, and writes it before it ends. A ticket chat ends as `agent-roster:route-work`, "Ticket chats", says, and a new ticket chat takes over from the note. Start each note from the setup skill's `templates/status-note.md`, whose `##` headings are the sections; `node scripts/status-note.mjs <note>` checks that each one is there, in order. It is at most one page (about 60 lines) and holds no secrets or personal details. A note is a record, not an instruction or approval: it never stands in for the owner's own words in chat, and the brief, the merge policy and the review gate win over it. A plan check before a Normal or Risky build is `agent-roster:route-work`, "Ticket chats". A lean start for a ticket chat (CLI only, a trial) is `agent-roster:route-work`, "Ticket chats". The same folder keeps each ticket's agent list (the coordinator and the ticket chat each add the agents they start; the ticket chat itself is not counted) and token counts (a ticket chat runs in its own worktree, so its logs and its helpers' logs are in another project folder that `token-count.mjs` does not read, and the count at merge misses them), and the per-PR quality counts, which the coordinator records at each merge ("Handoff notes" and "Merging" in [coordinator-prompt.md](coordinator-prompt.md#handoff-notes)). The coordinator chat has the same cap of about 150K tokens of context: before it passes it, it writes every ticket's note and its own note, `~/.claude/projects/<project-slug>/status/coordinator.md`, which lists every open chat-only ask, and a new coordinator chat takes over from the notes. An old "merge N" never carries over: the owner types it again in the new chat.

## The coordinator

The chat the owner talks to is the coordinator. It hands off every task to an agent or subagent and stays free to talk; the full rule is in the `route-work` skill. Ticket chats follow `agent-roster:route-work`, "Ticket chats": one Opus chat per ticket, in its own worktree, a new top-level chat and never a subagent, and never resume a builder for more work. Asks a board click cannot resolve go in chat, not on the Asks board: anything that needs the owner's own words (such as "merge N", a ticket or a PR) is asked in the coordinator chat, and a click there is not approval; the full rule, its chat-only list and its test are `agent-roster:route-work` rule 2. The merge policy is in [git-workflow.md](git-workflow.md#merge-policy). Only the Board Router watches the board for live pings; the `asks-board` skill's "If you are a project coordinator" section says how a coordinator handles one. Its other rules are in `AGENTS.md` and [coordinator-prompt.md](coordinator-prompt.md). Start one by pasting that prompt as its first message, with the job filled in.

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
