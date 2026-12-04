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
        self.assertIsNotNone(self.fields)

    def test_name_matches_folder(self):
        self.assertEqual(self.fields["name"].strip(), SKILL.parent.name)

    def test_model_invocation_is_off(self):
        self.assertEqual(self.fields.get("disable-model-invocation", "").strip(), "true")

    def test_body_rules_are_present(self):
        for rule in (
            "only when the user types `/ask-me`",
            "one item per turn",
            "at most 2 options",
            "your own pick",
            "nothing else is waiting on you",
            "nothing is waiting on you.",
            "read the board first",
            "(\"2 of 3\")",
            "\"stop\" ends the run",
            "an old approval or silence never counts as a yes",
            "a chat-only row is never the answer",
            "do not list the rest",
            "skip anything the user has since answered",
            "chat-only list in the `asks-board` skill's \"add an ask\" section",
            "only those words count",
            "never \"yes\" or an option number",
            "close it as the `asks-board` skill says",
            "\"skip\" or \"later\" leaves an item open",
            "only words typed in answer to this ask count",
            "for an item that is not chat-only",
            "give no options and suggest a value",
            "a click, option or note on a chat-only row does not count as an answer; keep the item on the list",
            "if the item has a board row and is not chat-only, close it",
        ):
            with self.subTest(rule=rule):
                self.assertIn(rule.lower(), self.text.lower())


if __name__ == "__main__":
    unittest.main()
