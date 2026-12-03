---
name: ask-me
description: Manual only. The user types /ask-me to have this chat ask back, one at a time, every question, decision, approval or ask of its own that the user has not answered yet.
disable-model-invocation: true
---

# Ask me

Run this only when the user types `/ask-me`. Never start it yourself.

## Steps

1. Look back over this chat. List every question, decision, approval or ask that you or a subagent put to the user and the user has not answered. Include asks that went on the Asks board and have no click yet, and asks a summary or report passed along. Skip anything the user has since answered or made moot.
2. If the list is empty, say so in one line and stop.
3. Ask the first item. Ask one item per turn, then wait for the answer. Do not list the rest.
4. After each answer, act on it or note it as the user said it. Then ask the next item. Drop an item the answer made moot.
5. When none are left, say so in one line.

## How to ask each item

- It stands alone. Give the context the user needs to answer without scrolling up.
- Give at most 2 options.
- Name your own pick, and say why in one short sentence.
- Use the user's own words for anything on the chat-only list in the `asks-board` skill. An answer typed here counts. Never treat a silent or earlier reply as a yes.
- Do not ask about things you can settle yourself.
