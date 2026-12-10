# asks-board

One page for the asks your Claude chats need you to click. Asks that need your typed words stay in the chat.

- Each chat adds an "ask" (do, decide or approve) to a claude.ai artifact board. The board shows every project at once, grouped, with a filter per project and per kind.
- You tick it, press an option, press "Not needed" or leave a note. The result shows right next to the card you clicked.
- The page saves the click, then sends a comment to Claude. One chat, the **Board Router**, watches the board and forwards the ping to the chat that asked, by session id. That wakes the chat even if it is closed.
- A comment only wakes the router: any wake runs one sweep over all rows. Each row records `forwardedAt` and `forwardTries`, so a row is sent again after 30 minutes if the chat did not close it, at most 3 times. A scheduled task, the board sweeper, runs the same sweep every 30 minutes, so a click arrives even when the router is down. The page shows "Router offline since <time>" (or the sweeper) after 35 quiet minutes, and a row that was sent 3 times without an answer in red.
- The chat acts, closes the row and replies in the thread. A row shows as Closed only when its status is `closed`. Each click clears the chat's old `ackAt`, so a new answer is never hidden.
- Closed rows older than 30 days are hidden on the page; the "Show closed asks older than 30 days" button above the Closed list brings them back. Nothing is ever deleted.
- Only asks a board click can resolve go on the board, and a click there is not approval. Asks a board click cannot resolve go in chat, not on the Asks board. Anything that needs your own words (such as "merge N") is asked in the coordinator chat. The chat-only list: "merge N", filing, editing or closing a ticket, opening a PR, creating or deleting a branch or worktree, changing the merge policy, allowing a second fix check, any ask with an option that leads to a chat-only step, and anything else that needs your own words (a deploy, accepting a security risk, a value to paste, a push beyond normal work). An agent's normal work branch, worktree or push needs no new yes. The home of this rule, with its full test, is `agent-roster:route-work` rule 2, in the agent-roster plugin.

To get a fixed board page after a change merges, republish `board-template.html` as the `asks-board` skill's "Changing this skill or the board page" section says. Rows an older page left with an `ackAt` but not `closed` then show under "Waiting for the chat"; the owning chat's next check-in closes them (see "A row needs you" in the `asks-board` skill). Rows of a chat that no longer checks in stay there for now.

## What is here

```
skills/asks-board/            daily rules: add asks, check in, sweep, coordinator, router and sweeper rules
skills/ask-me/                manual-only /ask-me: the chat asks back what you have not answered, one at a time
skills/asks-board-setup/      setup steps + board-template.html (the board page)
                              + scripts/check-board-page.mjs (tests the page's section, 30-day hide, click, ping, option, filter and receipt logic, the delivery, stuck-row and health rules, that one click sends one ping, and that the page only reads routes)
```

Personal values never go in this repo. Each user keeps them in `~/.claude/asks-board.md`:

```
Board: https://claude.ai/artifact/<id>
Owner: <first name>
```

## /ask-me

Type `/ask-me` in any Claude Code chat. The chat looks back over its own conversation and finds every question, decision, approval or ask you have not answered. It asks them one per turn. Each question stands alone, gives at most 2 options and names the chat's own pick. When none are left, it says so in one line.

It reads the board first and closes a board row when you answer it here. For anything on the chat-only list, you type the exact words (such as `merge 42`); an option pick does not count. You can say "skip" or "stop".

It runs only when you type it. Its frontmatter sets `disable-model-invocation: true`, so Claude never loads it on its own. If the bare `/ask-me` does not run, type `/asks-board:ask-me`.

## Set it up

```
/plugin marketplace add EliRobinson/ai-utils
```

```
/plugin install asks-board@ai-utils
```

Project-to-chat routes live in the board's own `routes` collection.

To set up, ask Claude: "Set up my Asks board". The `asks-board-setup` skill publishes the page, writes the config file, seeds the routes and tests a ping.

To edit the skill from a local clone of this repo instead, symlink it (do not also install the plugin):

```bash
ln -s <clone>/plugins/asks-board/skills/asks-board ~/.claude/skills/asks-board
```

## Change it

The source lives here, in the public `ai-utils` repo (EliRobinson/ai-utils). Every change goes through a feature branch and a PR, never a push to `main`, and the new board page is published only after the PR merges. The steps are in the `asks-board` skill's "Changing this skill or the board page" section; outside contributors also see Contributing in the root README.

## Limits

- Pings reach only chats on the same computer. A chat on another one sees the click when it next checks the board.
- If the router chat is closed, the sweeper delivers about every 30 minutes, sometimes later, while the app is open and the computer is awake. Answers stay on the board either way.
- The sweeper is a desktop scheduled task you create yourself, with its own folder and allow list (the `asks-board-setup` skill's Step 4 and "Limits"). It cannot run with the app closed or the computer asleep. A chat also checks the board when it starts and each time you message it.
- Only one chat may watch the board.
- A local router gets no live wake-ups: `watch` answers "not_armed" because only a cloud chat can be woken. In the router chat, set a small model such as Haiku with `/model`, then start `/loop 1m` with the prompt in the `asks-board-setup` skill's Step 4. The loop runs only while that chat stays open, so start it again if it stops. A click then usually arrives in about 1 to 2 minutes. That is a rough figure from one test, not a promise. The sweeper stays as the backup. It runs every 30 minutes and a run has been seen to start up to about 15 minutes late, so on its own a click can wait about 45 minutes.
- The router needs permission to use the board tools. If auto mode blocks the wake-up, you allow its tools yourself, in the router chat's own settings. An agent never edits that file. The `asks-board-setup` skill's "Limits to tell the user" lists the tools.
