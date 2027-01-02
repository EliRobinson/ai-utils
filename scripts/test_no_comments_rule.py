from __future__ import annotations

import re
import unittest
from pathlib import Path

from test_validate_plugins import vp


def no_comments_section(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    return re.search(r"^## NO COMMENTS IN CODE\n.*?(?=^## |\Z)", text, re.M | re.S).group().strip()


class NoCommentsSection(unittest.TestCase):
    def test_the_section_is_the_same_in_the_template(self):
        self.assertEqual(no_comments_section(vp.REPO_AGENTS_MD), no_comments_section(vp.GUARDRAILS))


if __name__ == "__main__":
    unittest.main()
