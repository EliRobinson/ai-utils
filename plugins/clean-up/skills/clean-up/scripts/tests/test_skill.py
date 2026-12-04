"""Guard tests for the /clean-up skill's text.

    python3 -m unittest discover -s scripts/tests     (from the skill folder)

The skill is prose, so these tests check the lines that keep it safe: it runs
only when typed, every git command it shows is one plain command, none of
them forces or deletes by hand, and the yes comes before the removal.
"""
import re
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2] / "SKILL.md"
REPO = Path(__file__).resolve().parents[6]
CLEANUP_CHECK = REPO / "plugins/agent-roster/skills/setup-agentic-workflow/scripts/cleanup-check.mjs"

TEXT = SKILL.read_text()
FRONT, BODY = TEXT.split("\n---\n", 1)
# Sections by heading, so a rename fails with a clear message.
SECTIONS = {m.group(1).strip(): m.group(2)
            for m in re.finditer(r"^## ([^\n]+)\n(.*?)(?=^## |\Z)", BODY, re.S | re.M)}


def section(prefix):
    for title, text in SECTIONS.items():
        if title.startswith(prefix):
            return text
    raise AssertionError(f"SKILL.md has no '## {prefix}' section")


def commands(text):
    """Every git command the text shows, in backticks or in a fenced block."""
    found = re.findall(r"`([^`\n]+)`", text)
    fenced = re.findall(r"```.*?\n(.*?)```", text, re.S)
    found += [line.strip() for block in fenced for line in block.splitlines()]
    return [c for c in found if c.startswith("git ")]


# Text no command the skill shows may hold.
BANNED = re.compile(
    r"\sbranch\s+-[a-zA-Z]*D"      # branch -D, -dD: force delete
    r"|--force\b|\s-f\b"
    r"|\s(clean|reset|prune|push|update-ref)\b"
    r"|&&|;|\||\$\(")


def banned(command):
    return bool(BANNED.search(command))


RUNNABLE = "".join(section(p) for p in ("1.", "2.", "3.", "4.", "5."))

# (command, banned?) : the checker catches what it must and leaves the safe forms.
BANNED_CASES = [
    ("git branch -D 'x'", True),
    ("git branch -dD 'x'", True),
    ("git worktree remove --force '/w'", True),
    ("git worktree remove -f '/w'", True),
    ("git push origin --delete 'x'", True),
    ("git update-ref -d refs/heads/x", True),
    ("git clean -fd", True),
    ("git status && git branch -d 'x'", True),
    ("git branch -d 'x'", False),
    ("git -C '/w' worktree remove '/w'", False),
    ("git -C '/w' switch --detach 'abc'", False),
]

# The firm lines of the Rules section, exact.
REQUIRED_RULES = [
    "Never force anything",
    "`git branch -d`, never `-D`",
    "without `--force`",
    "Never use `rm`",
    "Run each git command alone",
    "Never delete a remote branch",
    "another agent or session owns",
    "Keep any worktree with uncommitted changes, untracked files",
]

# Removal commands the skill must show, exactly.
REQUIRED_COMMANDS = [
    "git -C '<wt>' branch -d '<branch>'",
    "git -C '<wt>' switch --detach '<target>'",
    "git -C '<wt>' worktree remove '<wt>'",
    "git -C '<this worktree>' branch -d '<branch>'",
]


class SkillTextTests(unittest.TestCase):
    def test_only_the_user_can_start_it(self):
        self.assertRegex(FRONT, r"(?m)^disable-model-invocation: true$")

    def test_name_matches_folder(self):
        self.assertRegex(FRONT, r"(?m)^name: clean-up$")

    def test_banned_check_catches_what_it_must(self):
        for command, expected in BANNED_CASES:
            with self.subTest(command=command):
                self.assertEqual(banned(command), expected)

    def test_commands_hold_no_banned_text(self):
        for command in commands(RUNNABLE):
            with self.subTest(command=command):
                self.assertFalse(banned(command))

    def test_the_skill_shows_its_removal_commands(self):
        shown = commands(RUNNABLE)
        for command in REQUIRED_COMMANDS:
            with self.subTest(command=command):
                self.assertIn(command, shown)

    def test_rules_keep_the_firm_lines(self):
        rules = section("Rules")
        for phrase in REQUIRED_RULES:
            with self.subTest(phrase=phrase):
                self.assertIn(phrase, rules)

    def test_the_status_check_keeps_ignored_files_in_view(self):
        self.assertIn("--ignored=matching --untracked-files=all", section("2."))

    def test_the_pr_check_needs_nothing_left_over_and_the_default_base(self):
        text = section("2.")
        self.assertIn("`0`", text)
        self.assertIn("baseRefName", text)

    def test_the_yes_must_be_the_users_own_typed_words(self):
        self.assertIn("Their own typed words are the yes", section("3."))

    def test_no_rm_command_is_run(self):
        self.assertNotRegex(RUNNABLE, r"`rm\s")

    def test_the_yes_step_comes_before_the_remove_step(self):
        titles = list(SECTIONS)
        ask = next(i for i, t in enumerate(titles) if t.startswith("3."))
        remove = next(i for i, t in enumerate(titles) if t.startswith("4."))
        self.assertLess(ask, remove)

    def test_the_cache_list_matches_the_coordinator_cleanup_check(self):
        if not CLEANUP_CHECK.is_file():
            self.skipTest("agent-roster is not in this checkout")
        listed = re.search(r"CACHE_FOLDERS = \[(.*?)\]", CLEANUP_CHECK.read_text(), re.S).group(1)
        for folder in re.findall(r'"([^"]+)"', listed):
            with self.subTest(folder=folder):
                self.assertIn(f"`{folder}`", section("2."))

    def _script_block(self):
        if not (REPO / "plugins/agent-roster").is_dir():
            self.skipTest("agent-roster is not in this checkout")
        self.assertTrue(CLEANUP_CHECK.is_file(), "cleanup-check.mjs moved: update CLEANUP_CHECK")
        found = re.search(r"DELETE_STEPS = \[(.*?)\n\];", CLEANUP_CHECK.read_text(), re.S)
        self.assertIsNotNone(found, "DELETE_STEPS not found in cleanup-check.mjs")
        return found.group(1)

    def _delete_steps(self):
        """DELETE_STEPS from cleanup-check.mjs as (label, command), minus D1
        (the remote delete, which the skill never runs), with the skill's
        `<target>` standing in for the script's `<head>`."""
        steps = re.findall(r'\["([^"]+)", "([^"]+)"\]', self._script_block())
        return [(label, command.replace("<head>", "'<target>'")) for label, command in steps if label != "D1"]

    def _skill_steps(self):
        """Every command on the numbered steps of section 4, in order."""
        return [c for line in re.findall(r"^\d\. .*$", section("4."), re.M) for c in commands(line)]

    def test_every_delete_step_entry_in_the_script_is_read(self):
        # An entry the pattern cannot parse would otherwise drop out unseen.
        entries = re.findall(r"^\s*\[", self._script_block(), re.M)
        parsed = re.findall(r'\["([^"]+)", "([^"]+)"\]', self._script_block())
        self.assertEqual(len(parsed), len(entries),
                         "DELETE_STEPS has an entry the test's regex cannot read: fix the regex")

    def test_the_skill_shows_each_local_delete_step_of_the_coordinator_cleanup_check(self):
        shown = self._skill_steps()
        for label, command in self._delete_steps():
            with self.subTest(step=label):
                self.assertIn(command, shown,
                              f"cleanup-check.mjs step {label} is not in the skill's section 4: "
                              "update SKILL.md to match, or the script if it changed on purpose")

    def test_the_skill_runs_no_delete_command_the_coordinator_cleanup_check_lacks(self):
        # Catches a step removed from the script, or reworded in the skill.
        allowed = {command for _, command in self._delete_steps()}
        marks = ("branch -d", "worktree remove", "switch --detach", "--unset-upstream", "@{upstream}")
        for command in self._skill_steps():
            if any(mark in command for mark in marks):
                with self.subTest(command=command):
                    self.assertIn(command, allowed,
                                  f"the skill runs a delete command the script lacks: {command}")

    def test_the_skill_runs_its_delete_steps_in_the_coordinator_order(self):
        # The upstream read (rev-parse) is left out: the skill reads it first on
        # purpose, to know what to restore if a later step fails.
        shown = self._skill_steps()
        wanted = [c for _, c in self._delete_steps() if "rev-parse" not in c and c in shown]
        self.assertEqual(wanted, [c for c in shown if c in wanted],
                         "section 4 runs the delete steps in a different order than DELETE_STEPS")

    def test_the_skill_does_not_delete_a_remote_branch(self):
        # Pins D1 by name, on top of the banned-command check.
        self.assertNotIn("push origin --delete", RUNNABLE,
                         "the skill must never delete a remote branch")


if __name__ == "__main__":
    unittest.main()
