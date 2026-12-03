# asks-board

One page for the asks your Claude chats need you to click. Asks that need your typed words stay in the chat.

- Each chat adds an "ask" (do, decide or approve) to a claude.ai artifact board. The board shows every project at once, grouped, with a filter per project and per kind.
- You tick it, press an option, press "Not needed" or leave a note. The result shows right next to the card you clicked.
- The page saves the click on the row. The chat that asked reads it when it starts and each time you message it; nothing watches the board. To wake a closed chat, open it and say "check board".
- The chat acts and closes the row. A row shows as Closed only when its status is `closed`. Each click clears the chat's old `ackAt`, so a new answer is never hidden.
- Closed rows older than 30 days are hidden on the page; the "Show closed asks older than 30 days" button above the Closed list brings them back. Nothing is ever deleted.
- Only asks a board click can resolve go on the board, and a click there is not approval. Asks a board click cannot resolve go in chat, not on the Asks board. Anything that needs your own words (such as "merge N") is asked in the coordinator chat. The chat-only list: "merge N", filing, editing or closing a ticket, opening a PR, creating or deleting a branch or worktree, changing the merge policy, allowing a second fix check, any ask with an option that leads to a chat-only step, and anything else that needs your own words (a deploy, accepting a security risk, a value to paste, a push beyond normal work). An agent's normal work branch, worktree or push needs no new yes. The home of this rule, with its full test, is `agent-roster:route-work` rule 2, in the agent-roster plugin.

To get a fixed board page after a change merges, republish `board-template.html` as the `asks-board` skill's "Changing this skill or the board page" section says. Rows an older page left with an `ackAt` but not `closed` then show under "Waiting for the chat"; the owning chat's next check-in closes them (see "A row needs you" in the `asks-board` skill). Rows of a chat that no longer checks in stay there for now.

## What is here

```
skills/asks-board/            daily rules: add asks, check in, wake a closed chat
skills/ask-me/                manual-only /ask-me: the chat asks back what you have not answered, one at a time
skills/asks-board-setup/      setup steps + board-template.html (the board page)
                              + scripts/check-board-page.mjs (tests the page's section, 30-day hide, click, option, filter and receipt logic, that one click makes one save, and that the page has no comment or ping code)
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

Then ask Claude: "Set up my Asks board". The `asks-board-setup` skill publishes the page, writes the config file and tests a click.

To edit the skill from a local clone of this repo instead, symlink it (do not also install the plugin):

```bash
ln -s <clone>/plugins/asks-board/skills/asks-board ~/.claude/skills/asks-board
```

## Change it

The source lives here, in the public `ai-utils` repo (EliRobinson/ai-utils). Every change goes through a feature branch and a PR, never a push to `main`, and the new board page is published only after the PR merges. The steps are in the `asks-board` skill's "Changing this skill or the board page" section; outside contributors also see Contributing in the root README.

## Limits

- A chat sees a click only when it starts or when you message it. Answers wait on the board until then.
- No chat watches the board, and there are no pings or timed checks.
