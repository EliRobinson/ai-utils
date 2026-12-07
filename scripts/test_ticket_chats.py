"""Tests for the one-chat-per-ticket rule (#75), and its one home (#83).

validate-plugins.py runs these with the other scripts/test_*.py files.
"""

from __future__ import annotations

import unittest
from unittest import mock

from test_validate_plugins import scan, vp

RULE = "one-chat-per-ticket rule"

# (line, whether it brings back a resume-a-builder or message-per-report rule)
OLD_RESUME_RULE_CASES = [
    ("Work on a fourth only if your coordinator sends a new approach.", True),
    ("after the third, wait until your coordinator sends a new approach", True),
    ("ask the owner on the Asks board or in chat, pass on results, take new requests", True),
    ("take new requests and answer the owner promptly.", True),
    ("Every item goes to a new agent or subagent, in its own git worktree", True),
    ("- Ask only when the choice is real. Give at most 2 options.", True),
    ("- Talk to peers directly (`SendMessage`).", True),
    ("Resume the builder with the next task.", True),
    ("Resume the implementer with the next task.", True),
    ("Resume an implementer with the next task.", True),
    ("Message the builder again with the fix.", True),
    ("Do not resume a builder; start a new agent.", False),
    ("Never resume a builder.", False),
    ("Don't resume a builder; start a new agent.", False),
    ("Don’t resume a builder; start a new agent.", False),
    ("Never resume a builder or message it for more work; new work after a report is a new, short brief.", False),
    ("Act once per group of related reports.", False),
    ("- After a failed delete D<n>: resume. Run C4 and C5 again.", False),
    ("Rerun a failed reviewer once, in the foreground, with the same model.", False),
]


def full_text(path):
    """Every term the rule table holds `path` to, one per line."""
    return "\n".join(vp.TICKET_CHAT_RULE_TERMS.get(path, [])) + "\n"


def run_check(texts) -> list[str]:
    """check_ticket_chats with `texts(path)` as each file's text and no rule docs scanned."""
    with mock.patch.multiple(vp, problems=[], read_or_fail=texts, rule_docs=lambda: []):
        vp.check_ticket_chats()
        return list(vp.problems)


class OldResumeRule(unittest.TestCase):
    def test_pattern_flags_the_right_lines(self):
        for line, flagged in OLD_RESUME_RULE_CASES:
            with self.subTest(line=line):
                self.assertEqual(bool(vp.OLD_RESUME_RULE.search(line)), flagged)

    def test_a_doc_with_the_old_rule_is_reported(self):
        problems = scan(lambda: vp.check_ticket_chats(terms={}), "ok", {"doc.md": "Work on a fourth only if asked."})
        self.assertEqual(problems, [f"doc.md:1: {vp.OLD_RESUME_RULE_MESSAGE}"])


class TicketChatTerms(unittest.TestCase):
    def test_complete_files_pass(self):
        self.assertEqual(run_check(full_text), [])

    def test_a_missing_term_is_reported(self):
        for path, terms in vp.TICKET_CHAT_RULE_TERMS.items():
            for term in terms:
                with self.subTest(file=vp.rel(path), term=term):
                    problems = run_check(lambda p: full_text(p).replace(term, "") if p == path else full_text(p))
                    self.assertEqual(problems, [f"{vp.rel(path)}: must contain {term!r} (any case), part of the {RULE}"])

    def test_only_the_home_states_the_whole_rule(self):
        # Pinned on purpose (#83): route-work's "Ticket chats" is the one full home.
        self.assertEqual({path for path, terms in vp.TICKET_CHAT_RULE_TERMS.items()
                          if set(vp.TICKET_CHAT_TERMS) <= set(terms)}, {vp.ROUTE_WORK})

    def test_the_own_yes_list_names_each_ask(self):
        self.assertEqual([ask in vp.OWN_YES_LIST for ask in
                          ("a security risk", "creating or editing a ticket", "a delete", '"merge n"')],
                         [True] * 4)


# (what the bullet says, a term of it): one case per behaviour of the plan check (#97)
PLAN_CHECK_CASES = [
    ("it is written for a Normal or Risky ticket", "plan check before a normal or risky build"),
    ("the ticket chat guesses the level", "`review-level.mjs` needs a diff, so it guesses"),
    ("a Small ticket skips it", "small skips it"),
    ("it lives next to the agent list, from the template",
     "`<status>/<ticket>-plan.md` from the setup skill's `templates/plan-note.md`, next to `<ticket>-agents.txt`"),
    ("the script checks it", "`node scripts/status-note.mjs` checks it"),
    ("it has four sections in order, one page, no secrets",
     "sections open questions, files to change, approach, risks, in that order; about one page; no secrets"),
    ("a fresh spec-critic checks it and the owner is not asked",
     "the owner is not asked to approve it"),
    ("no builder starts on an open question", "no builder starts while an open question is unanswered"),
    ("an off-plan edit is a finding", "an edit to a file not in the plan is a finding, not a block"),
]


class PlanCheckRule(unittest.TestCase):
    def test_route_work_states_each_part(self):
        for what, term in PLAN_CHECK_CASES:
            with self.subTest(what):
                self.assertIn(term, "\n".join(vp.TICKET_CHAT_RULE_TERMS[vp.ROUTE_WORK]))

    def test_route_work_text_holds_each_part(self):
        text = vp.ROUTE_WORK.read_text(encoding="utf-8").lower()
        for what, term in PLAN_CHECK_CASES:
            with self.subTest(what):
                self.assertIn(term, text)

    def test_only_the_home_states_the_whole_plan_rule(self):
        self.assertEqual({path for path, terms in vp.TICKET_CHAT_RULE_TERMS.items()
                          if set(vp.PLAN_CHECK_TERMS) <= set(terms)}, {vp.ROUTE_WORK})


if __name__ == "__main__":
    unittest.main()
