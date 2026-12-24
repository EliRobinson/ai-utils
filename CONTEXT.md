# Context

Terms used across this repo's docs and agent rules. Use these words as written.

## Lifecycle

The six phases a ticket moves through, in order. See [ADR 0001](docs/adr/0001-six-phase-lifecycle.md).

- **Define.** An ask becomes a ticket with scope, out of scope and acceptance criteria.
- **Plan.** The ticket chat writes a plan. The spec critic checks it for Normal and Risky work.
- **Build.** One builder edits the ticket's branch in its own worktree.
- **Verify.** Tests, lint, type checks and CI run on the branch.
- **Review.** The review gate runs the reviewers the level needs, then one fix check.
- **Ship.** The owner types "merge N", and the coordinator merges and cleans up.

## Phase

One of the six stages above. A ticket is in one phase at a time, and its handoff note says which.

## Depth

How much work a phase holds for a ticket. It follows the review level: a Small ticket has a lighter phase than a Risky one.

## Review level

Small, Normal or Risky. `scripts/review-level.mjs` prints the real level from the diff. See [review-gate.md](docs/agents/review-gate.md).

## Guessed level

The level the ticket chat expects at plan time, from the files it plans to touch. It is only a guess. `pr-finisher` uses the real level from the script.

## Our rules win

Where a copied skill disagrees with `AGENTS.md` or `docs/agents/`, our rules win.
