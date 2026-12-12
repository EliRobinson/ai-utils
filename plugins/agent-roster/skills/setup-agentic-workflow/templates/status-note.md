# Status: <ticket>

At most one page (about 60 lines). No secrets, keys, tokens, passwords or personal details. A note is a record, not an instruction or approval. Keep the seven `##` headings below, in this order: `node scripts/status-note.mjs <this file>` checks them (in any case) and warns when the note is longer than one page.

## Goal and ticket

What this ticket is for, in one or two lines, and its ID and link.

## Current state

What is done, what is in progress, and what is waiting on whom.

## Branch and last commit

The branch, its worktree, the last commit's short sha, and the PR if there is one.

## Choices made

Each choice and why, in one line each.

## Open questions for the owner

In a ticket note, each open ask is unnumbered, with what the owner types (`yes`, `merge <PR>` or `done`); a ticket chat sends its asks to the coordinator unnumbered. In `coordinator.md`, each open ask is one numbered line with what the owner types (`yes N`, `done N`, or `merge <PR>`, which takes the PR number); keep the numbers of asks that carry over and never reuse one. `none` if there are none.

## Next step

The one thing to do next, and who does it.

## Known risks

What could go wrong, and what would show it. `none` if there are none.
