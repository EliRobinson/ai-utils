# Context

Terms used across this repo's docs and agent rules. Use these words as written.

## Lifecycle

The six phases a ticket moves through, in order. See [ADR 0001](docs/adr/0001-six-phase-lifecycle.md).

- **Define.** An ask becomes a ticket with scope, out of scope and acceptance criteria.
- **Plan.** For Normal and Risky work, the ticket chat writes a plan and the spec critic checks it.
- **Build.** One builder edits the ticket's branch in its own worktree.
- **Verify.** Tests, lint and type checks run locally on the branch.
- **Review.** The review gate runs the reviewers the level needs, then a fix check if anything was fixed.
- **Ship.** The `validate` CI check passes, then the coordinator merges as the merge policy allows (here `ask`: the owner types "merge N") and cleans up.

## Phase

One of the six stages above. A ticket is in one phase at a time, and its handoff note is meant to say which (a target, see ADR 0001 section 2).

## Depth

How much work a phase holds for a ticket. It follows the review level: Small tickets do less in each phase than Risky ones. ADR 0001 section 3 has the table.

## Review level

Small, Normal or Risky. `scripts/review-level.mjs` prints the real level from the diff. See [review-gate.md](docs/agents/review-gate.md).

## Guessed level

The level the ticket chat expects at plan time, from the files it plans to touch. It is only a guess. `pr-finisher` uses the real level from the script.

## Copied skill

A skill copied byte for byte from another pack into `plugins/agent-roster/skills/`, with a `SOURCE.md` (pinned commit, SHA-256 of every file) and the original `LICENSE`. It is not edited. Compare a vendored skill, which carries a stated change. `scripts/validate-plugins.py` checks the hashes.

## Precedence

The rule that this repo's own rules (`AGENTS.md`, `docs/agents/`) beat a copied skill when the two disagree. See [ADR 0001](docs/adr/0001-six-phase-lifecycle.md).
