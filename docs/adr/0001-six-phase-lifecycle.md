# 0001. Six phases for all work, and our rules win

Status: accepted

## Context

agent-roster already has the parts of a workflow: tickets, ticket chats, a builder, a review gate and a merge step. It has no shared names for the stages between an ask and a merge. Each doc describes the flow in its own words, and a ticket's handoff note does not say where the ticket is.

Other skill packs describe work as a set of phases. We want shared phase names and a rule for how much work each phase gets. We do not want a copied skill to override our safety rules.

## Decision

### 1. Six phases

Work moves through six phases, in order. A ticket is in one phase at a time.

| Phase | What happens | Who runs it today |
| --- | --- | --- |
| Define | An ask becomes a ticket with scope, out of scope and acceptance criteria. | `ticket-writer`, after the owner's yes |
| Plan | For Normal and Risky work, the ticket chat writes a plan and the spec critic checks it. Small work skips the plan. | the ticket chat, `spec-critic` |
| Build | One builder edits the ticket's branch in its own worktree. | an implementer agent |
| Verify | Tests, lint and type checks run locally on the branch. | the builder, then `pr-finisher` |
| Review | The review gate runs the reviewers the level needs, then a fix check if anything was fixed. | `pr-finisher` and the critics |
| Ship | The `validate` CI check passes, then the coordinator merges as the merge policy allows (here `ask`: the owner types "merge N") and cleans up. | the coordinator |

The phases name stages. They add no new approvals and remove none. If review or CI fails, the ticket goes back to Build, fixes land as new commits, and it moves forward again.

### 2. The handoff note says the phase

A ticket's handoff note says which phase the ticket is in. Put it on the first line of "Current state". This is a target: no template or doc asks for it yet, so a later ticket wires it into the handoff note template and `docs/agents/multi-agent.md`. Until then, a chat may add the line by hand.

### 3. Depth by review level

The review level (Small, Normal, Risky) already says how risky a change is. The same level sets how deep each phase goes.

| Phase | Small | Normal | Risky |
| --- | --- | --- | --- |
| Define | short ticket | ticket with spec areas (the files and docs the change touches) | ticket with spec areas and "never do" boundaries (what the change must not touch) |
| Plan | none | plan file, spec critic check | plan file, spec critic check, one doubt pass (a second look for flaws in the plan) |
| Build | one builder | builder, small slices, simplify own diff | same, plus a security pass (a check of the diff for security holes before review) |
| Verify | tests | tests | tests, plus a runtime check where there is UI (screenshots stay required for any front-end change at every level) |
| Review | as the gate says | as the gate says | as the gate says |
| Ship | merge | merge | merge, plus a one-line rollback note in the PR |

This table is a target for later tickets, not a change to any agent file today. Each row that changes agent behaviour lands in its own ticket and PR.

### 4. The ticket chat guesses the level

The real level comes from `scripts/review-level.mjs`, and it is known only from the diff, after the build. So the ticket chat guesses the level at plan time from the files it plans to touch, using the same path rules as the script. `pr-finisher` still uses the real level from the script. If the real level is higher than the guess, the review gate still applies the higher level. Do not go back and write a plan after the fact.

### 5. Our rules win

Where a copied skill disagrees with `AGENTS.md` or `docs/agents/`, our rules win. This line is also in `AGENTS.md`, so every agent sees it. A copied skill can add guidance but cannot relax a rule.

## Never adopted

These parts of other skill packs are not adopted, now or by default:

- Their hooks. They are opt-in there. Some rewrite source files on disk, which is unsafe with many worktrees.
- Their reviewer personas. We keep our critics, which have a set model, read-only tools and names that the Review record uses.
- Their git skill. It conflicts with ours on trunk merges, hard-reset save points and tag pushes, and it has no PR rule.
- Their cross-vendor step, which sends code to another vendor's tools.

## Unchanged safety rules

This decision changes none of these:

- The review-gate hook, the level script, the written Review record, and one review round plus one fix check by a different agent.
- Merging only as the merge policy allows: under `ask`, after the owner types "merge N" in chat.
- Never push to `main`, never force push, never bypass hooks.
- The main-checkout guard, and one item, one worktree, one branch, one PR, one editing agent at a time.
- Tickets before branches, and the owner's yes before a ticket is filed or edited.
- Read-only critics.
- Public and private repos kept apart.

## Consequences

- Docs and handoff notes share one set of phase names. See `CONTEXT.md`.
- Later tickets can add skills per phase. Each one is checked against the precedence line.
- A reader can tell from a handoff note what comes next for a ticket.
- The phase table is a target. Until a ticket changes an agent file, behaviour stays as it is today.
