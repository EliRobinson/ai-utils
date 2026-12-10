"""Tests for the coordinator chat's context cap rule (#110).

validate-plugins.py runs these with the other scripts/test_*.py files.
"""

from __future__ import annotations

import unittest
from unittest import mock

from test_validate_plugins import vp

CASES = [(path, term) for path, terms in vp.COORDINATOR_CAP_RULE_TERMS.items() for term in terms]


def run_check(texts) -> list[str]:
    """check_coordinator_cap_rule with `texts(path)` as each file's text."""
    with mock.patch.multiple(vp, problems=[], read_or_fail=texts):
        vp.check_coordinator_cap_rule()
        return list(vp.problems)


def without(path, term):
    """Each file's text, with every `term` (in any case) removed from `path`."""
    def texts(p):
        text = p.read_text(encoding="utf-8")
        if p != path:
            return text
        low, cut = text.lower(), term.lower()
        while cut in low:
            i = low.index(cut)
            text, low = text[:i] + text[i + len(cut):], low[:i] + low[i + len(cut):]
        return text
    return texts


class CoordinatorCapRule(unittest.TestCase):
    def test_the_repo_passes(self):
        self.assertEqual(run_check(lambda path: path.read_text(encoding="utf-8")), [])

    def test_removing_a_term_gives_one_problem_naming_file_and_term(self):
        for path, term in CASES:
            with self.subTest(path=vp.rel(path), term=term):
                self.assertEqual(run_check(without(path, term)),
                                 [f"{vp.rel(path)}: must contain {term!r} (any case), "
                                  "part of the coordinator context cap rule"])


if __name__ == "__main__":
    unittest.main()
