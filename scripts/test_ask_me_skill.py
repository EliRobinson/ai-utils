"""Tests for the manual-only /ask-me skill in the asks-board plugin.

To run only these, from the repo root:

    python3 -B -m unittest discover -s scripts -p 'test_ask_me_skill.py'
"""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SKILL = ROOT / "plugins" / "asks-board" / "skills" / "ask-me" / "SKILL.md"

_spec = importlib.util.spec_from_file_location("validate_plugins", HERE / "validate-plugins.py")
vp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(vp)


class AskMeSkill(unittest.TestCase):
    def setUp(self):
        self.text = SKILL.read_text()
        self.fields = vp.frontmatter_fields(self.text)

    def test_frontmatter_parses(self):
        self.assertIsNotNone(self.fields)

    def test_name_matches_folder(self):
        self.assertEqual(self.fields["name"].strip(), "ask-me")

    def test_model_invocation_is_off(self):
        self.assertEqual(self.fields.get("disable-model-invocation", "").strip(), "true")

    def test_body_rules_are_present(self):
        for rule in (
            "only when the user types `/ask-me`",
            "one item per turn",
            "at most 2 options",
            "your own pick",
            "none are left, say so in one line",
        ):
            with self.subTest(rule=rule):
                self.assertIn(rule.lower(), self.text.lower())


if __name__ == "__main__":
    unittest.main()
