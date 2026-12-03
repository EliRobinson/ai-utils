"""Guard tests for the /clean-up skill's text.

    python3 -m unittest discover -s scripts/tests     (from the skill folder)

The skill is prose, so these tests check the lines that keep it safe: it runs
only when typed, every git command it shows is one plain command, and none of
them forces or deletes by hand.
"""
import re
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2] / "SKILL.md"
TEXT = SKILL.read_text()
FRONT = TEXT.split("\n---\n", 1)[0]
BODY = TEXT.split("\n---\n", 1)[1]
SPANS = re.findall(r"`([^`\n]+)`", BODY)
GIT_SPANS = [s for s in SPANS if s.startswith("git ")]
# The Rules section names the banned commands so the skill can forbid them.
RUNNABLE = BODY.split("## 1. Look", 1)[1]
RUNNABLE_GIT = [s for s in re.findall(r"`([^`\n]+)`", RUNNABLE) if s.startswith("git ")]

# (banned text, why)
BANNED_IN_COMMANDS = [
    (re.compile(r"\sbranch\s+-D\b"), "branch -D force-deletes"),
    (re.compile(r"--force\b"), "--force"),
    (re.compile(r"\s-f\b"), "-f"),
    (re.compile(r"\sclean\b"), "git clean"),
    (re.compile(r"\sreset\b"), "git reset"),
    (re.compile(r"\sprune\b"), "git worktree prune"),
    (re.compile(r"\spush\b"), "push, so no remote branch is deleted"),
    (re.compile(r"&&|;|\||\$\("), "a command chain"),
]

# Words the Rules section must keep.
REQUIRED_RULES = [
    "Never force anything",
    "`git branch -d`, never `-D`",
    "without `--force`",
    "Never use `rm`",
    "Run each git command alone",
    "Never delete a remote branch",
    "another agent or session owns",
    "Their own typed words are the yes",
    "Keep any worktree with uncommitted changes, untracked files",
]


class SkillTextTests(unittest.TestCase):
    def test_only_the_user_can_start_it(self):
        self.assertRegex(FRONT, r"(?m)^disable-model-invocation: true$")

    def test_name_matches_folder(self):
        self.assertRegex(FRONT, r"(?m)^name: clean-up$")

    def test_it_shows_git_commands(self):
        self.assertGreater(len(RUNNABLE_GIT), 8)

    def test_commands_hold_no_banned_text(self):
        for command in RUNNABLE_GIT:
            for pattern, why in BANNED_IN_COMMANDS:
                with self.subTest(command=command, why=why):
                    self.assertIsNone(pattern.search(command))

    def test_every_removal_uses_the_safe_form(self):
        removals = [c for c in RUNNABLE_GIT if " branch -d" in c or "worktree remove" in c]
        self.assertEqual(len(removals), 3)  # branch -d twice, worktree remove once

    def test_branch_delete_is_lowercase_d(self):
        for command in RUNNABLE_GIT:
            if " branch " in command and "--unset-upstream" not in command and "--format" not in command:
                with self.subTest(command=command):
                    self.assertIn(" branch -d ", command)

    def test_rules_keep_the_firm_lines(self):
        rules = BODY.split("## 1. Look", 1)[0] + BODY.split("## 3.", 1)[1].split("## 4.", 1)[0]
        for phrase in REQUIRED_RULES:
            with self.subTest(phrase=phrase):
                self.assertIn(phrase, rules)

    def test_no_rm_command_is_run(self):
        self.assertNotRegex(RUNNABLE, r"`rm\s")

    def test_waits_for_a_yes_before_removing(self):
        self.assertLess(BODY.index("## 3. Show the list and ask"), BODY.index("## 4. Remove"))


if __name__ == "__main__":
    unittest.main()
