---
name: ask-me
description: Manual only. The user types /ask-me to have this chat ask back, one at a time, every question, decision, approval or ask that this chat or its subagents put to the user and the user has not answered yet.
disable-model-invocation: true
---

# Ask me

Run this only when the user types `/ask-me` (or `/asks-board:ask-me`). Never start it yourself.

## Steps

1. Read the board first, as the `asks-board` skill's "Check in" section says, and pick up any clicks. Then look back over this chat. List every question, decision, approval or ask that you or a subagent put to the user and the user has not answered. Include asks on the board with no click yet, and a subagent's ask that its report passed on. Skip anything the user has since answered or made moot. A click, option or note on a chat-only row does not count as an answer; keep the item on the list.
2. If the list is empty, say "Nothing is waiting on you." and stop. If you cannot see the earlier part of this chat, say so in that line.
3. Say how many items are open, then ask the first one. Ask one item per turn and wait for the answer. Do not list the rest.
4. After each answer, act on it, or record it in the user's words if there is nothing to do yet. Say in one short line what you did. If the item has a board row and is not chat-only, close it as the `asks-board` skill says and put the user's answer in its `detail`. For a chat-only item, handle its board row as that skill's "A chat-only row is never the answer" says (its `detail` says "Moved to chat: <question>."), and act only on the user's typed words. Then ask the next item, with its place in the count ("2 of 3").
5. "Skip" or "later" leaves an item open and moves on. "Stop" ends the run. When none are left, say "Nothing else is waiting on you." and how many were skipped, if any.

## How to ask each item

- It stands alone. Give the context the user needs to answer without scrolling up.
- Give at most 2 options, and say the user can type something else. If there are more than 2, show the 2 you think most likely. If the answer is free text (a value to paste), give no options and suggest a value.
- Name your own pick (or your suggested value or words), and say why in one short sentence.
- An item on the chat-only list in the `asks-board` skill's "Add an ask" section needs the user's own typed words. Give no option letters for it. Say the exact words to type, such as "Type `merge 42` to merge it." Only those words count, never "yes" or an option number. Each such item needs its own words.
- For an item that is not chat-only, a reply the user typed before you asked, which answers the item directly, settles it. For a chat-only item, only words typed in answer to this ask count. A reply to a different question, an old approval or silence never counts as a yes.
- Do not ask about things you can settle yourself.
