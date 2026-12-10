# Changelog

Entries start at 1.3.0. Earlier changes are in the git history of `plugins/asks-board`; 1.2.0 (chat-only asks) is described under agent-roster 1.14.0 in `plugins/agent-roster/CHANGELOG.md`.

## 2.3.1

Docs only (#109). A local Board Router gets no live wake-ups, and its reply can be refused.

**Upgrade steps:**

1. Update the plugin, then restart Claude Code.
2. If your router is a local chat: in the router chat, set a small model such as Haiku with `/model`, then start `/loop 1m` with the prompt in the asks-board-setup skill's Step 4. The loop runs only while that chat stays open. If it stops, start it again.

**Changes:**

- **Local router.** `watch` answers "not_armed" (reason "no_address") in a local chat, because only a cloud chat can be woken. The skill, the setup skill and the README now say so. They tell you to run the router on a `/loop`, with the sweeper as the backup. The sweeper runs every 30 minutes, and a run has been seen to start up to about 15 minutes late, so on its own a click can wait about 45 minutes.
- **Router reply.** If `reply_comment` refuses with `summon_already_answered`, the router calls it once more with `continues_reply_id` set to the id of the standing auto-reply in that thread (taken from the refusal, or else from `read_comments`). A second refusal is logged, not retried.

## 2.3.0

Delivery that survives a dead router (#99). A comment now only wakes the router, each row records whether it was sent, a scheduled sweeper delivers when the router is down, and the page shows health.

**Upgrade steps:**

1. Update the plugin: `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils`, then restart Claude Code.
2. Republish `board-template.html` as the `asks-board` skill's "Changing this skill or the board page" section says.
3. Restart the router chat so it loads the new rules.
4. Create the board sweeper yourself: a desktop scheduled task, every 30 minutes, with the prompt in the `asks-board-setup` skill's Step 4, and add the allow rules its "Limits" lists. Press "Run now" once. If it cannot send, use the health-only prompt there.
5. Run the delivery test (Step 5b): stop the router, click a row, and check that the chat gets it within 30 minutes and, once the router has been quiet for 35 minutes, the page shows the router as offline.

**Changes:**

- **Sweep.** Any wake of the router (ping, start, resume) runs one sweep over all rows. The router no longer matches a thread to a row, reads `by_user` or reads comment text. After the sweep it replies "Sent to <chat>." or "Nothing to forward." and resolves each ping thread whose row it handled.
- **Delivery state on the row.** New fields `forwardedAt` and `forwardTries`. A sender claims a row with `ifVersion` before it sends, so the router and the sweeper never send twice. A row is sent again 30 minutes after the last send if it still needs its chat, at most 3 times. A click on the page resets both fields.
- **Board sweeper.** A desktop scheduled task runs the same sweep every 30 minutes. It never watches, never touches comments and never acts on a row. The router's old 30-minute backup sweep is gone; its 30-minute timer now only writes `routerSeenAt`.
- **Health on the page.** `routes/_health` holds `routerSeenAt` and `sweeperSeenAt`. The page shows "Board Router offline since <time>." or the same for the board sweeper after 35 minutes (each with a next step, and announced to screen readers when it changes), and a row with 3 failed tries in red: "Sent 3 times, no answer. Open <chat> and tell it to check the board." `_health` is not a project route.
- **Fresh routes.** A coordinator checks its own `routes` row at every check-in and fixes `session` and `sessionId` with `update`.

## 2.2.0

The Board Router, pings and `routes` come back (#91). The 30-day hide of old closed rows, the Show older button and the other 2.0.0 gains stay. The waiting-on-you-in-your-chats count does not come back.

**Upgrade steps:**

1. Update both plugins together. `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils` and `claude plugin update agent-roster@ai-utils` (1.28.0), then restart Claude Code.
2. Republish `board-template.html` as the `asks-board` skill's "Changing this skill or the board page" section says, now with `capabilities: {"assets": {}, "db": {}, "comments": {}}` and `contract: "latest"`. Until you do, a click only saves the row and no chat is pinged.
3. Pick one chat as the Board Router and start it (the `asks-board-setup` skill, Step 4). It is the only chat that watches the board. Stop the watch in every other chat that lists the board, with `mcp__claude-artifacts__unwatch`.
4. Check that each project has a `routes` row (`session` and `sessionId`). A coordinator adds or fixes its own row when it starts. The page sends no ping for a project with no route.
5. Allow the router's tools yourself, in the router chat's own settings (the `asks-board-setup` skill's "Limits to tell the user" lists them). No agent edits settings. Without them, auto mode can block the router's live wake-up.
6. Rerun agent-roster's `setup-agentic-workflow` in each repo, as agent-roster 1.28.0 says, and start a new coordinator chat there.
7. Run the ping test: click the test row and check that the asking chat wakes.

**Changes:**

- **The Board Router is back.** One chat watches the board and forwards each ping to the chat that asked, by `sessionId`, with a `ListAgents` fallback. It only forwards. Its limits:
  - It never acts on a row.
  - It forwards only when the newest comment in the thread is the owner's.
  - It takes the project and the message from the row, not from the comment.
  - It logs one line per ping.

  The `asks-board` skill's "Instant pings through one router" section has the coordinator and router rules, with the board tools that exist now: the `mcp__claude-artifacts__db_*` tools for data, and `watch`, `unwatch`, `read_comments`, `reply_comment` and `resolve_comment` for comments. The old `ArtifactData` and `ArtifactComments` names are gone.
- **A coordinator reads the row, not the ping.** It does not watch the board and does not message the router back. A chat still checks the board when it starts and each time you message it, as the backup.
- **Two sweeps, no other timers.** One startup sweep (no `where` filter, limit 1000, skip closed rows) and one backup sweep every 30 minutes (the newest 50 rows, with a high-water mark).
- **The page pings again.** A tick, an option, "Not needed" or a note saves the row and posts one comment that starts `[asks-board] project=<project> | from=<chat> | ask=<doc_id>`, keeping its `threadId`. The page reads `routes` (read only) and posts no ping for a project with no route (`hasRoute()`).
- **Setup** picks and starts the router, seeds `routes`, lists the router limits and runs the ping test.
- `scripts/check-board-page.mjs` tests the ping text, the one-click-one-ping rule, the `routes` read and the 30-day cases, and checks that no waiting-count code is in the page.

## 2.1.0

- **New `/ask-me` skill** (#90). Type `/ask-me` in a chat and it looks back over its own conversation for every question, decision, approval or ask you have not answered. It asks them one per turn, with at most 2 options and its own pick named, and says so in one line when none are left. It sets `disable-model-invocation: true`, so it runs only when you type it. Update with `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils`. If the bare `/ask-me` does not run, type `/asks-board:ask-me`.

## 2.0.1

- **The chat-only rule's text moved; nothing changed in its meaning** (#83). The skill and README keep one pointer: asks a board click cannot resolve go in chat, not on the Asks board, anything that needs the user's own words is asked in chat, and a click there is not approval. They keep a one-line chat-only list ("merge N", a ticket, a PR, creating or deleting a branch or worktree, the merge policy, a second fix check, any ask with an option that leads to a chat-only step, and anything else that needs the user's own words: a deploy, accepting a security risk, a value to paste, a push beyond normal work), and say that a normal work branch, worktree or push needs no new yes. The full rule and its test are in agent-roster's `route-work` rule 2 (agent-roster 1.27.0). Update with `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils`, and rerun agent-roster's `setup-agentic-workflow` in each repo.

## 2.0.0

A breaking change: the Board Router, pings, comment threads, timed sweeps and the "waiting on you in your chats" count are gone (#77).

**Upgrade steps:**

1. Stop the Board Router's watch first, before you update the plugins. In the router chat, run `ArtifactComments` with `action: "watch"`, `on: false` and `url` = the board. Check that `action: "watch"` with no url no longer lists the board. Do the same in any other chat that lists it.
2. Update both plugins together. `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils` and `claude plugin update agent-roster@ai-utils` (1.25.0), then restart Claude Code.
3. Republish `board-template.html` as the `asks-board` skill's "Changing this skill or the board page" section says, now with `capabilities: {"assets": {}, "db": {}}`. Until you do, the old page still posts a comment on each click, which no chat forwards any more.
4. Retire the router chat (archive it), or reuse it as an ordinary chat. Nothing sends it work any more.
5. Rerun agent-roster's `setup-agentic-workflow` in each repo, as agent-roster 1.25.0 says, and start a new coordinator chat there.
6. Old `routes` rows, and `chatWaiting` and `threadId` fields, can stay. Nothing reads them, so there is no need to delete them.

**Changes:**

- **A chat checks the board only when it starts and each time you message it.** No chat watches the board, nothing pings a chat, and there is no startup or 30-minute sweep. To wake a closed chat, open it and say "check board". The `asks-board` skill's "Check in" and "Wake a closed chat" sections say so.
- **The page has no comment or ping code.** A click only saves the row; the result line no longer says whether a ping reached the chat. The page no longer reads `routes`, and the publish step no longer asks for the `comments` capability.
- **No "waiting on you in your chats" count.** The header block, its helpers and the "Nothing to click here." summary are gone, and coordinators no longer write `chatWaiting`. The "Waiting for the chat" section stays.
- **Closed rows older than 30 days are hidden** on the page, by `updatedAt`. A row with no `updatedAt`, or one that is not an ISO date, still shows. The Closed heading counts both ("Closed 5 · 12 older"), and "Show closed asks older than 30 days (N)" above the Closed list brings them back. The Closed list has no other cap. Nothing is changed or deleted.
- **Setup is shorter.** No router to pick, no routes to seed, and the test is a click followed by a message to the chat, run in the coordinator's start step 2.
- `scripts/check-board-page.mjs` tests the 30-day hide, the Closed counts and the Show older button, and checks that the page has no comment, ping, `routes` or waiting-count code. The ping, `routes` and `chatWaiting` cases are gone.

## 1.5.1

- **The chat-only list says "allowing a second fix check"** in place of "allowing a third review round", and the own-words example says "run a second fix check", to match agent-roster 1.22.0, where a PR gets one round of review and then a fix check (#71). Update with `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils`.

## 1.5.0

**Upgrade steps:**

1. Update both plugins together. `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils` and `claude plugin update agent-roster@ai-utils` (1.21.0), then restart Claude Code. Until step 3 is done in a repo, tell its running coordinator to keep two kinds of rows on the board: unfinished cleanup after a merge, and CI runs you approve on GitHub. Its old prompt does not name these exceptions. A click or note on one is still never approval.
2. Rerun agent-roster's `setup-agentic-workflow` in each repo set up before agent-roster 1.21.0, and merge its setup PR. If you keep your own tracker copies of the agents (an MCP ticketing tool), also tell the setup skill "change ticketing tool", because this agent-roster update makes the old copies stale. Then restart Claude Code before you start the new coordinator chat.
3. Start a new coordinator chat in each repo. Tell it to move its open rows for asks now on the chat-only list to chat, as the `asks-board` skill's "A chat-only row is never the answer" says. These include asks about branches, worktrees, pushes, closing tickets and the merge policy. Keep rows for unfinished cleanup after a merge, or for a CI run you approve on GitHub, on the board. The board page has not changed, so you do not need to republish it.

**Changes:**

- **The chat-only list names more asks** (#69): creating or deleting a branch or worktree, pushing, closing a ticket and changing the merge policy. The skill and README use the same words as agent-roster 1.21.0, and the skill's description points to the list. An ask on the list fails the "can a board click alone unblock this?" test.
- **The list says where to ask, never whether to ask.** It adds no new approval, and an agent's normal work branch, worktree or push needs no new yes.
- **Two kinds of row stay on the board.** The skill and both agent-roster coordinator prompt copies say that unfinished cleanup after a merge, and a CI run you approve on GitHub, are exceptions to the list. A click or note on one of them is never approval. The rules for when to add those rows have not changed.

## 1.4.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils`, then restart Claude Code.
2. Republish `board-template.html` as the `asks-board` skill's "Changing this skill or the board page" section says. Until you do, the board you have shows no chat count.
3. Restart or resume each project coordinator and the Board Router so they load the new skill. Coordinators then write `chatWaiting` on their next chat-only question or check-in; until each does, its project shows no count.

**Changes:**

- **"N waiting on you in your chats" in the board header** (#38). Chat-only asks (a merge, a ticket, a new PR) are not board rows, so the board did not show that a chat was waiting on you. Now the header shows how many are waiting, with each project's count and when it was updated.
  - The count lives on the project's `routes` row as `chatWaiting: {count, updatedAt}`. Only that project's coordinator writes it: when it asks a chat-only question, when your typed answer arrives, and at each check-in.
  - It is read-only: no buttons, and the page never writes `routes`. It is plain text, not a live region, so it is never announced.
  - Only counts above 0 show. A bad count (missing, not a number, negative, not whole) is ignored. A count older than 24 hours, with no readable time, or dated more than 5 minutes ahead is muted and says "may be out of date"; the headline then says how many of them may be out of date. A coordinator that stops checking in leaves a stale line, not no line.
  - While a chat waits on you, or the chat counts could not be read, the summary says "Nothing to click here." instead of "You’re all caught up." when the board has nothing for you.
  - The Board Router ignores `chatWaiting`: it never pings, routes or reacts to it.
- `scripts/check-board-page.mjs` tests the new display, checks that the page only reads `routes`, and checks that the router rules say to ignore `chatWaiting`.

## 1.3.1

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils`, then restart Claude Code.
2. Republish `board-template.html` as the `asks-board` skill's "Changing this skill or the board page" section says. Until you do, the board you have keeps the old subtitle.

**Changes:**

- **Board subtitle says what the board holds** (#39). It now reads "Asks a click can settle." and tells you that asks needing a typed answer, like a merge, a ticket or a new PR, come up in your chats. Before, it said the board held everything your chats need from you. The two empty-state messages say the same. No layout or styling changed.

## 1.3.0

**Upgrade steps:**

1. `claude plugin marketplace update ai-utils`, then `claude plugin update asks-board@ai-utils`, then restart Claude Code.
2. Republish `board-template.html` as the `asks-board` skill's "Changing this skill or the board page" section says. Until you do, the board you have keeps the old behaviour.

**Changes:**

- **One click sends one ping** (#32). A fast double click, or a click while the last one was still saving, could save the row twice and ping the chat twice.
  - The card stays busy until both the save and the ping have ended, failed or not. Before, it was free again once the comment anchor settled, which could be before the ping was sent.
  - While a card saves, its tick, option buttons and Not needed are disabled, and the card has `aria-busy="true"`. If one of them had focus, focus goes back to it when the save ends.
  - A click that sets what the row already has (a second click on the chosen answer, or Done on a done card) saves and pings nothing. The card says "Already set, so nothing was saved or sent. To tell the chat more, add a note."
  - Once a save ends, the page reads the row as saved even before the live update arrives, so a quick repeat click still changes nothing.
  - A click waits at most 2 seconds for the comment anchor, and at most 15 seconds for the save and for the ping, so a card never stays locked.
  - While a card saves, its note's Send note button waits too. A note sent anyway stays in the box, and the card says to send it again in a moment. Before, it was lost.
- `scripts/check-board-page.mjs` tests the same-answer check, the busy hold and the time limits, and checks that the page source keeps the disabled controls, `aria-busy` and the note guard.
