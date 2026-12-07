"""Tests for the criteria-to-tests rule (#100).

validate-plugins.py runs these with the other scripts/test_*.py files.
"""

from __future__ import annotations

import unittest
from unittest import mock

from test_validate_plugins import vp

CASES = [(path, term) for path, terms in vp.CRITERIA_RULE_TERMS.items() for term in terms]


def run_check(texts) -> list[str]:
    """check_criteria_rule with `texts(path)` as each file's text."""
    with mock.patch.multiple(vp, problems=[], read_or_fail=texts):
        vp.check_criteria_rule()
        return list(vp.problems)


class CriteriaRule(unittest.TestCase):
    def test_the_repo_passes(self):
        self.assertEqual(run_check(lambda path: path.read_text(encoding="utf-8")), [])

    def test_removing_a_term_gives_one_problem_naming_file_and_term(self):
        for path, term in CASES:
            with self.subTest(path=vp.rel(path), term=term):
                def texts(p, path=path, term=term):
                    text = p.read_text(encoding="utf-8")
                    return text.replace(term, "") if p == path else text

                problems = run_check(texts)
                self.assertEqual(len(problems), 1)
                self.assertIn(str(vp.rel(path)), problems[0])
                self.assertIn(repr(term), problems[0])


if __name__ == "__main__":
    unittest.main()
