"""Tests for one full home per rule (#83): each pointer says its phrase, keeps its
safety words and gives the link computed from the home, and no rule doc but the
home holds a full copy. Edits are in memory only.

validate-plugins.py runs these with the other scripts/test_*.py files.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path
from unittest import mock

from test_validate_plugins import BOARD_ROUTER_RULE, rule_home, vp

HAND_OFF_RULE = rule_home("## Hand off every task")
CHAT_ASK_RULE = rule_home("2. **Asks a board click cannot resolve go in chat, not on the Asks board.**")
REVIEW_GATE_RULE = rule_home("## One round, then a fix check")
TICKET_CHAT_RULE = rule_home("## Ticket chats")
TICKET_CHAT_YES_RULE = next(rule for rule in vp.RULE_HOMES if rule.heading == "## Ticket chats" and rule is not
                            TICKET_CHAT_RULE)
LEAN_START_RULE = next(rule for rule in vp.RULE_HOMES
                       if vp.LEAN_START_PHRASE in {pointer.phrase for pointer in rule.pointers.values()})
GATE_ANCHOR = "#one-round-then-a-fix-check"


def rule_problems(rule, texts: dict[Path, str] | None = None, docs=()) -> list[str]:
    """check_rule_homes for `rule` alone, with `texts` (path -> text) in place of those
    files and `docs` as the only rule docs."""
    texts = texts or {}
    with mock.patch.multiple(vp, problems=[], RULE_HOMES=[rule], rule_docs=lambda: list(docs),
                             read_or_fail=lambda p: texts[p] if p in texts else p.read_text(encoding="utf-8")):
        vp.check_rule_homes()
        return list(vp.problems)


def pointer_problems(rule, path: Path, edit) -> list[str]:
    """rule_problems for `rule` and its pointer `path` alone, with `edit(text)` as the pointer's text."""
    return rule_problems(rule._replace(pointers={path: rule.pointers[path]}),
                         {path: edit(path.read_text(encoding="utf-8"))})


def drop(term: str):
    """An edit that removes every `term`, in any case."""
    return lambda text: re.sub(re.escape(term), "", text, flags=re.I)


def elsewhere(text: str, any_case: bool = True):
    """An edit that moves every `text` (in any case, or in this case only) out of the pointer
    into a paragraph of its own at the end."""
    return lambda body: f"{drop(text)(body) if any_case else body.replace(text, '')}\n\n{text}\n"


def copy_problem(path: Path, link: str, i: int, n: int, what: str) -> str:
    return f"{vp.rel(path)}: copy {i} of {n} of the pointer to {link} {what}"


# (rule, pointer file, copies of the pointer it holds today) for each file with more than one copy.
# Pinned on purpose, so the expected counts do not come from the code under test.
MORE_THAN_ONE_COPY: list = []


def copies(rule, path: Path) -> int:
    """How many copies of `rule`'s pointer `path` holds today: as pinned above, else one."""
    return next((n for pinned, file, n in MORE_THAN_ONE_COPY if pinned is rule and file == path), 1)


def must_say(pointer, link: str) -> str:
    return f"must say {pointer.phrase!r} and point to {link}"


def must_keep(term: str) -> str:
    return f"must keep {term!r} (any case)"


def must_name(section: str) -> str:
    return f"must name the {section!r} section"


def full_copy(rule, pointer, link: str, terms: bool = True, section: bool = True) -> str:
    """A well-formed copy of `pointer`: its phrase and link, with its terms and the home's section
    unless left out."""
    parts = [pointer.phrase, link]
    if terms:
        parts += pointer.terms
    if section and rule.section:
        parts.append(rule.section)
    return " ".join(parts)


class PointerChecks:
    """The pointer checks every one-home rule gets. A subclass sets RULE; each test
    runs once per pointer file."""

    RULE = None

    def assertEachPointer(self, edit, message) -> None:
        for path, pointer in self.RULE.pointers.items():
            link = vp.expected_link(self.RULE, path)
            with self.subTest(file=str(vp.rel(path))):
                expected = [f"{vp.rel(path)}: {message(pointer, link)}"] if message else []
                self.assertEqual(pointer_problems(self.RULE, path, edit(pointer, link)), expected)

    def test_each_pointer_passes(self):
        self.assertEachPointer(lambda pointer, link: lambda text: text, None)

    def test_a_missing_phrase_fails(self):
        self.assertEachPointer(lambda pointer, link: drop(pointer.phrase), must_say)

    def test_a_missing_link_fails(self):
        self.assertEachPointer(lambda pointer, link: drop(link), must_say)

    def assertEveryCopyLacks(self, path: Path, edit, what: str) -> None:
        """`edit` on the pointer file `path` leaves each of its pinned copies lacking `what`."""
        link, n = vp.expected_link(self.RULE, path), copies(self.RULE, path)
        self.assertEqual(pointer_problems(self.RULE, path, edit),
                         [copy_problem(path, link, i, n, what) for i in range(1, n + 1)])

    def test_a_missing_safety_term_fails(self):
        for path, pointer in self.RULE.pointers.items():
            for term in pointer.terms:
                with self.subTest(file=str(vp.rel(path)), term=term):
                    self.assertEveryCopyLacks(path, drop(term), must_keep(term))

    def test_a_link_only_outside_the_pointer_paragraph_fails(self):
        self.assertEachPointer(lambda pointer, link: elsewhere(link), must_say)

    def test_a_safety_term_only_outside_the_pointer_paragraph_fails(self):
        for path, pointer in self.RULE.pointers.items():
            for term in pointer.terms:
                with self.subTest(file=str(vp.rel(path)), term=term):
                    self.assertEveryCopyLacks(path, elsewhere(term), must_keep(term))

    def test_a_section_named_only_outside_the_pointer_paragraph_fails(self):
        if not self.RULE.section:
            self.skipTest("this rule names no section")
        for path in self.RULE.pointers:
            with self.subTest(file=str(vp.rel(path))):
                self.assertEveryCopyLacks(path, elsewhere(self.RULE.section, any_case=False),
                                          must_name(self.RULE.section))


def with_copy(copy: str):
    """An edit that adds `copy` as a paragraph of its own at the end."""
    return lambda text: f"{text}\n\n{copy}\n"


# (case, the parts the added copy leaves out, the gaps it must report: rule, pointer -> list)
# A case runs only for pointers that have every part it leaves out.
ADDED_COPY_CASES = [
    ("missing terms", {"terms"}, lambda rule, pointer: [must_keep(term) for term in pointer.terms]),
    ("missing section", {"section"}, lambda rule, pointer: [must_name(rule.section)]),
    ("complete", set(), lambda rule, pointer: []),
]


class EveryPointerCopy(unittest.TestCase):
    """Every block that holds a pointer's phrase and link keeps its terms (#84) and names the home's
    section (#86), not only the best one."""

    def every_pointer(self):
        for rule in vp.RULE_HOMES:
            for path, pointer in rule.pointers.items():
                yield rule, path, pointer, vp.expected_link(rule, path)

    def test_an_added_copy_reports_only_what_it_leaves_out(self):
        for case, left_out, gaps in ADDED_COPY_CASES:
            for rule, path, pointer, link in self.every_pointer():
                has = {"terms": bool(pointer.terms), "section": bool(rule.section)}
                if not all(has[part] for part in left_out):
                    continue
                with self.subTest(case, file=str(vp.rel(path)), phrase=pointer.phrase):
                    copy = full_copy(rule, pointer, link, terms="terms" not in left_out,
                                     section="section" not in left_out)
                    n = copies(rule, path) + 1  # the added copy is the last
                    self.assertEqual(pointer_problems(rule, path, with_copy(copy)),
                                     [copy_problem(path, link, n, n, gap) for gap in gaps(rule, pointer)])


class HandOffPointers(PointerChecks, unittest.TestCase):
    RULE = HAND_OFF_RULE


class BoardRouterPointers(PointerChecks, unittest.TestCase):
    RULE = BOARD_ROUTER_RULE


class ChatAskPointers(PointerChecks, unittest.TestCase):
    RULE = CHAT_ASK_RULE

    def test_the_pointer_files_are_pinned(self):
        # Pinned on purpose: a pointer dropped by mistake would otherwise go unchecked.
        self.assertEqual(set(self.RULE.pointers), {
            vp.GUARDRAILS, vp.REPO_AGENTS_MD, vp.COORDINATOR_PROMPT, vp.REPO_COORDINATOR_PROMPT, vp.MULTI_AGENT,
            vp.REPO_MULTI_AGENT, vp.SETUP_SKILL_MD, vp.AGENT_ROSTER_README, vp.ASKS_BOARD_SKILL,
            vp.ASKS_BOARD_README})

    def test_each_pointer_keeps_not_approval_and_own_words(self):
        self.assertEqual({pointer.terms for pointer in self.RULE.pointers.values()},
                         {(vp.NOT_APPROVAL, 'own words (such as "merge n"')})


class ReviewGatePointers(PointerChecks, unittest.TestCase):
    RULE = REVIEW_GATE_RULE

    def test_the_pointer_files_are_pinned(self):
        # Pinned on purpose: a pointer dropped by mistake would otherwise go unchecked.
        self.assertEqual(set(self.RULE.pointers), {
            vp.GUARDRAILS, vp.REPO_AGENTS_MD, vp.COORDINATOR_PROMPT, vp.REPO_COORDINATOR_PROMPT, vp.ROUTE_WORK,
            vp.SETUP_SKILL_MD, vp.AGENT_ROSTER_README, vp.PR_FINISHER})

    def test_pr_finisher_keeps_what_goes_to_the_owner(self):
        self.assertEqual(self.RULE.pointers[vp.PR_FINISHER].terms[:3], (
            "an open blocker or an open security-critic finding goes to the owner", "do not open the pr",
            "never filed as a ticket unless the owner chooses that"))


class TicketChatPointers(PointerChecks, unittest.TestCase):
    RULE = TICKET_CHAT_RULE

    def test_the_pointer_files_are_pinned(self):
        # Pinned on purpose: a pointer dropped by mistake would otherwise go unchecked.
        self.assertEqual(set(self.RULE.pointers), {
            vp.COORDINATOR_PROMPT, vp.REPO_COORDINATOR_PROMPT, vp.MULTI_AGENT, vp.REPO_MULTI_AGENT,
            vp.AGENT_ROSTER_README})


class TicketChatYesPointers(PointerChecks, unittest.TestCase):
    RULE = TICKET_CHAT_YES_RULE

    def test_the_pointer_files_are_pinned(self):
        # Pinned on purpose: a pointer dropped by mistake would otherwise go unchecked.
        self.assertEqual(set(self.RULE.pointers), {vp.COORDINATOR_PROMPT, vp.REPO_COORDINATOR_PROMPT})

    def test_each_pointer_keeps_the_own_yes_list(self):
        self.assertEqual({pointer.terms for pointer in self.RULE.pointers.values()},
                         {(vp.OWN_YES_LIST, "one yes never covers two of them")})


class LeanStartPointers(PointerChecks, unittest.TestCase):
    RULE = LEAN_START_RULE

    def test_the_pointer_files_are_pinned(self):
        # Pinned on purpose: a pointer dropped by mistake would otherwise go unchecked.
        self.assertEqual(set(self.RULE.pointers), {
            vp.COORDINATOR_PROMPT, vp.REPO_COORDINATOR_PROMPT, vp.MULTI_AGENT, vp.REPO_MULTI_AGENT,
            vp.AGENT_ROSTER_README})

    def test_the_home_is_the_ticket_chats_section(self):
        self.assertEqual((self.RULE.home, self.RULE.section), (vp.ROUTE_WORK, "Ticket chats"))


# (rule, a rule doc that is not its home: a full copy there must fail, pointer or not)
FULL_COPY_CASES = [
    (BOARD_ROUTER_RULE, vp.REPO_CI_DOC),
    (CHAT_ASK_RULE, vp.REPO_ISSUE_TRACKER),
    (REVIEW_GATE_RULE, vp.TICKET_WRITER),
    (TICKET_CHAT_RULE, vp.REVIEW_GATE),
    (LEAN_START_RULE, vp.REVIEW_GATE),
]


class FullCopies(unittest.TestCase):
    """No rule doc but the home holds a rule's full text (#83)."""

    def test_the_cases_cover_every_rule_with_a_full_text(self):
        self.assertEqual([rule for rule, _ in FULL_COPY_CASES], [rule for rule in vp.RULE_HOMES if rule.never_copied])

    def test_a_full_copy_in_any_other_rule_doc_fails(self):
        for rule, doc in FULL_COPY_CASES:
            for step in rule.never_copied:
                with self.subTest(file=str(vp.rel(doc)), step=step):
                    copy = {doc: f"{doc.read_text(encoding='utf-8')}\n{step}\n"}
                    self.assertEqual(rule_problems(rule._replace(pointers={}), copy, docs=[doc]),
                                     [f"{vp.rel(doc)}: copies {step!r} from the home of the rule; point to "
                                      f"{vp.expected_link(rule, doc)} instead"])

    def test_the_home_holds_the_full_text(self):
        for rule, _ in FULL_COPY_CASES:
            with self.subTest(home=str(vp.rel(rule.home)), heading=rule.heading):
                full = {rule.home: rule.home.read_text(encoding="utf-8") + "\n".join(rule.never_copied)}
                self.assertEqual(rule_problems(rule._replace(pointers={}), full, docs=[rule.home]), [])

    def test_a_link_to_the_home_is_the_home(self):
        repo_copy = vp.ROOT / "docs" / "agents" / "review-gate.md"  # a symlink to the template
        self.assertEqual(rule_problems(REVIEW_GATE_RULE._replace(pointers={}), docs=[repo_copy]), [])


# (case, rule, pointer file, the link it must give)
LINK_CASES = [
    ("a skill home, by its bare name", HAND_OFF_RULE, vp.COORDINATOR_PROMPT, "`route-work`"),
    ("a skill home, with the part it names", CHAT_ASK_RULE, vp.MULTI_AGENT, "`agent-roster:route-work` rule 2"),
    ("a file home, from the guardrails, read as AGENTS.md", REVIEW_GATE_RULE, vp.GUARDRAILS,
     f"](docs/agents/review-gate.md{GATE_ANCHOR})"),
    ("a file home, from a docs template, read next to it", REVIEW_GATE_RULE, vp.MULTI_AGENT,
     f"](review-gate.md{GATE_ANCHOR})"),
    ("a file home, from a README next to the plugin's files", REVIEW_GATE_RULE, vp.AGENT_ROSTER_README,
     f"](skills/setup-agentic-workflow/templates/docs-agents/review-gate.md{GATE_ANCHOR})"),
    ("a file home, from a pasted prompt", REVIEW_GATE_RULE, vp.REPO_COORDINATOR_PROMPT, "`docs/agents/review-gate.md`"),
    ("a file home, from a plugin file", REVIEW_GATE_RULE, vp.PR_FINISHER, "`docs/agents/review-gate.md`"),
]


class ExpectedLinks(unittest.TestCase):
    """The link a pointer gives is computed from the home and where the pointer is read (#83)."""

    def test_each_link_is_computed(self):
        for case, rule, path, link in LINK_CASES:
            with self.subTest(case):
                self.assertEqual(vp.expected_link(rule, path), link)


CI_HEADING = next(line for line in vp.REPO_CI_DOC.read_text(encoding="utf-8").splitlines() if line.startswith("#"))
# (case, a rule with one thing wrong, the problem)
BAD_HOME_CASES = [
    ("a skill that is not the home", HAND_OFF_RULE._replace(skill="asks-board"),
     f"validate-plugins.py: the skill 'asks-board' is not the home {vp.rel(vp.ROUTE_WORK)}"),
    ("a skill no plugin ships", HAND_OFF_RULE._replace(skill="agent-roster:no-such-skill"),
     f"validate-plugins.py: the skill 'agent-roster:no-such-skill' is not the home {vp.rel(vp.ROUTE_WORK)}"),
    ("a file home the setup does not write", vp.RuleHome(vp.REPO_CI_DOC, CI_HEADING, {}),
     f"validate-plugins.py: {vp.rel(vp.REPO_CI_DOC)} is no skill and no file the setup writes, so a pointer in a "
     "set-up repo cannot reach it"),
    ("a heading the home lacks", REVIEW_GATE_RULE._replace(heading="## No such heading", section=None),
     f"{vp.rel(vp.REVIEW_GATE)}: no '## No such heading' section, the home of a rule other files point to"),
    ("a section that is not the heading", REVIEW_GATE_RULE._replace(section="Review levels"),
     "validate-plugins.py: 'Review levels' is not part of the heading '## One round, then a fix check'"),
]


class BadHomes(unittest.TestCase):
    """A home its pointers could not reach in a set-up repo fails (#83)."""

    def test_each_bad_home_fails(self):
        for case, rule, problem in BAD_HOME_CASES:
            with self.subTest(case):
                self.assertEqual(rule_problems(rule._replace(pointers={})), [problem])


if __name__ == "__main__":
    unittest.main()
