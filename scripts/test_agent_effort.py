"""Tests for the low-effort rule for the cheap agents (#111).

validate-plugins.py runs these with the other scripts/test_*.py files.
"""

from __future__ import annotations

import unittest
from unittest import mock

from test_validate_plugins import vp


def frontmatter(extra: str = "") -> str:
    """A raw agent frontmatter block, as agent_effort_problems reads it."""
    return f"name: x\ndescription: d\ntools: Read\nmodel: sonnet\n{extra}"


PASSING = [
    ("lookup with low", "lookup", frontmatter("effort: low")),
    ("ticket-writer with low", "ticket-writer", frontmatter("effort: low")),
    ("mechanical-editor with low", "mechanical-editor", frontmatter("effort: low")),
    ("reviewer with no effort", "correctness-critic", frontmatter()),
    ("pr-finisher with no effort", "pr-finisher", frontmatter()),
]
FAILING = [
    ("cheap agent with no effort", "lookup", frontmatter()),
    ("cheap agent with medium", "ticket-writer", frontmatter("effort: medium")),
    ("cheap agent with two effort lines", "mechanical-editor", frontmatter("effort: low\neffort: low")),
    ("reviewer lowered", "security-critic", frontmatter("effort: low")),
    ("pr-finisher lowered", "pr-finisher", frontmatter("effort: low")),
    ("builder given any effort", "implementer-engine", frontmatter("effort: high")),
]


def run_route_work_check(texts) -> list[str]:
    """check_agent_effort with no agents and `texts(path)` as each file's text."""
    with mock.patch.multiple(vp, problems=[], read_or_fail=texts):
        vp.check_agent_effort([])
        return list(vp.problems)


class AgentEffort(unittest.TestCase):
    def test_allowed_effort_lines_pass(self):
        for label, name, block in PASSING:
            with self.subTest(label):
                self.assertEqual(vp.agent_effort_problems(name, block), [])

    def test_each_wrong_effort_line_gives_one_problem(self):
        for label, name, block in FAILING:
            with self.subTest(label):
                self.assertEqual(len(vp.agent_effort_problems(name, block)), 1)

    def test_the_repo_agents_pass(self):
        with mock.patch.object(vp, "problems", []):
            vp.check_agent_effort(vp.load_agents())
            self.assertEqual(vp.problems, [])

    def test_a_repo_cheap_agent_without_effort_fails(self):
        agent = vp.Agent(vp.AGENT_ROSTER / "agents" / "lookup.md", "", frontmatter(), [])
        with mock.patch.object(vp, "problems", []):
            vp.check_agent_effort([agent])
            self.assertEqual([("agents/lookup.md" in p) for p in vp.problems], [True])

    def test_removing_a_route_work_term_names_it(self):
        for term in vp.EFFORT_RULE_TERMS[vp.ROUTE_WORK]:
            with self.subTest(term=term):
                def texts(path, term=term):
                    return path.read_text(encoding="utf-8").replace(term, "")

                self.assertEqual([repr(term) in p for p in run_route_work_check(texts)], [True])


if __name__ == "__main__":
    unittest.main()
