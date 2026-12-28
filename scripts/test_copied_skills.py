"""Tests for the byte-for-byte copied skills (#139): a good copy passes, and any
drift from its SOURCE.md, or any file that should not be there, fails. The repo
level check (check_copied_skills) is covered with its folders patched to a
temp tree, and so are the destinations and file names build-skill-bundles.py
refuses. Edits are in a temp folder only.

validate-plugins.py runs these with the other scripts/test_*.py files.
"""

from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path
from typing import Callable, NamedTuple
from unittest import mock

from test_validate_plugins import vp

spec = importlib.util.spec_from_file_location("build_skill_bundles", Path(__file__).with_name("build-skill-bundles.py"))
bundles = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bundles)


class CopiedSkillCase(NamedTuple):
    name: str  # one full sentence: what the case shows
    change: Callable[[Path], None]  # edits a good copy in a temp folder
    expected: str  # a part of a problem it must report, or "" for none


def edit(rel_path: str, new_text: str) -> Callable[[Path], None]:
    def change(skill: Path) -> None:
        (skill / rel_path).parent.mkdir(parents=True, exist_ok=True)
        (skill / rel_path).write_text(new_text, encoding="utf-8")
    return change


def remove(rel_path: str) -> Callable[[Path], None]:
    return lambda skill: (skill / rel_path).unlink()


def link(rel_path: str, target: str) -> Callable[[Path], None]:
    def change(skill: Path) -> None:
        (skill / rel_path).unlink()
        (skill / rel_path).symlink_to(target)
    return change


def make_executable(rel_path: str) -> Callable[[Path], None]:
    return lambda skill: (skill / rel_path).chmod(0o755)


def source_text(skill: Path) -> str:
    return (skill / "SOURCE.md").read_text(encoding="utf-8")


def drop_source_line(prefix: str) -> Callable[[Path], None]:
    def change(skill: Path) -> None:
        kept = [line for line in source_text(skill).splitlines() if not line.startswith(prefix)]
        (skill / "SOURCE.md").write_text("\n".join(kept) + "\n", encoding="utf-8")
    return change


def add_source_line(line: str) -> Callable[[Path], None]:
    return lambda skill: (skill / "SOURCE.md").write_text(source_text(skill) + line + "\n", encoding="utf-8")


def sha_line(name: str, digest: str) -> str:
    return f"- SHA-256 `{name}`: `{digest}`"


LICENSE = "MIT License\n\nCopyright (c) 2025 Addy Osmani\n"
FILES = {"SKILL.md": "# Skill\n", "references/notes.md": "notes\n", "LICENSE": LICENSE}
SKILL = "good-skill"


def make_skill(root: Path, name: str = SKILL, commit: str = "a" * 40) -> Path:
    skill = root / name
    for rel_path, text in FILES.items():
        (skill / rel_path).parent.mkdir(parents=True, exist_ok=True)
        (skill / rel_path).write_text(text, encoding="utf-8")
    lines = [sha_line(rel_path, vp.sha256(text.encode())) for rel_path, text in FILES.items()]
    (skill / "SOURCE.md").write_text(f"# Source\n\n- Commit: `{commit}`\n" + "\n".join(lines) + "\n", encoding="utf-8")
    return skill


CASES = [
    CopiedSkillCase("A copy that matches its SOURCE.md passes.", lambda skill: None, ""),
    CopiedSkillCase("A changed byte in SKILL.md fails the hash check.", edit("SKILL.md", "# Skill!\n"),
                    "SKILL.md does not match its SHA-256"),
    CopiedSkillCase("A hash mismatch says how to recover.", edit("SKILL.md", "# Skill!\n"),
                    "restore it from the pinned commit"),
    CopiedSkillCase("A changed byte in a references file fails the hash check.",
                    edit("references/notes.md", "notes!\n"), "references/notes.md does not match its SHA-256"),
    CopiedSkillCase("A missing LICENSE fails.", remove("LICENSE"), "LICENSE is listed in SOURCE.md but is missing"),
    CopiedSkillCase("A LICENSE with another copyright holder fails.",
                    edit("LICENSE", "MIT License\n\nCopyright (c) 2025 Someone Else\n"),
                    "LICENSE is not the MIT text"),
    CopiedSkillCase("A missing SOURCE.md fails.", remove("SOURCE.md"), "SOURCE.md is missing"),
    CopiedSkillCase("A SOURCE.md that is a link fails.", link("SOURCE.md", "SKILL.md"), "SOURCE.md is missing or is a link"),
    CopiedSkillCase("A hook file that SOURCE.md does not list fails.",
                    edit("hooks.json", "{}\n"), "hooks.json is not listed in SOURCE.md"),
    CopiedSkillCase("A file that SOURCE.md does not list, such as a new SKILL.md in a subfolder, fails.",
                    edit("extra/SKILL.md", "x\n"), "extra/SKILL.md is not listed in SOURCE.md"),
    CopiedSkillCase("A script that SOURCE.md lists still fails, because only Markdown and LICENSE are allowed.",
                    lambda skill: (edit("hook.sh", "x\n")(skill), add_source_line(sha_line("hook.sh", vp.sha256(b"x\n")))(skill)),
                    "hook.sh is not LICENSE or Markdown"),
    CopiedSkillCase("An executable SKILL.md fails.", make_executable("SKILL.md"), "SKILL.md is executable"),
    CopiedSkillCase("A listed file that is missing fails.", remove("references/notes.md"),
                    "references/notes.md is listed in SOURCE.md but is missing"),
    CopiedSkillCase("A listed file that is a link fails.", link("references/notes.md", "../SKILL.md"),
                    "references/notes.md is listed in SOURCE.md but is missing or is a link"),
    CopiedSkillCase("A listed path with .. fails.", add_source_line(sha_line("../x.md", "0" * 64)),
                    "which is outside the folder"),
    CopiedSkillCase("A second hash line for SKILL.md fails, so a changed file cannot hide behind a later line.",
                    add_source_line(sha_line("SKILL.md", "0" * 64)), "SKILL.md more than once"),
    CopiedSkillCase("A SOURCE.md with no pinned commit fails.", drop_source_line("- Commit:"),
                    "SOURCE.md has no pinned commit line"),
    CopiedSkillCase("A SOURCE.md with no SKILL.md hash fails.", drop_source_line("- SHA-256 `SKILL.md`"),
                    "lists no SHA-256 for SKILL.md"),
]


class CopiedSkillChecks(unittest.TestCase):
    def test_each_case_reports_what_it_should(self):
        for case in CASES:
            with self.subTest(case.name), tempfile.TemporaryDirectory() as tmp:
                skill = make_skill(Path(tmp))
                case.change(skill)
                found = vp.copied_skill_problems(skill)
                if case.expected:
                    self.assertTrue(any(case.expected in problem for problem in found), found)
                else:
                    self.assertEqual(found, [])

    def test_a_missing_license_reports_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            skill = make_skill(Path(tmp))
            remove("LICENSE")(skill)
            self.assertEqual(len([p for p in vp.copied_skill_problems(skill) if "LICENSE" in p]), 1)


class RepoLevelCase(NamedTuple):
    name: str
    extras: Callable[[list[str]], list[str]]  # edits the good bundle-extras lines
    skills: Callable[[Path], None]  # edits the temp skills folder
    expected: str  # a part of a message it must print, or "" for none
    setup: Callable[[Path], None] = lambda setup: None  # edits the temp setup skill folder


def skill_names(root: Path) -> list[str]:
    return sorted(p.name for p in root.iterdir())


def add_bundle_line(destination: str) -> Callable[[list[str]], list[str]]:
    return lambda lines: lines + [f"../../x.mjs => {destination}"]


NAME_RULE = "use only letters, digits"  # a part of the message both scripts give for a refused name
BACKSLASH_FILE = "scripts/..\\skill-copies\\spec-driven-development\\EXTRA.md"  # one file name inside scripts/

REPO_CASES = [
    RepoLevelCase("Two good copies with their bundle lines pass.", lambda lines: lines, lambda root: None, ""),
    RepoLevelCase("A copy with no bundle line is told which line to add.", lambda lines: lines[1:],
                  lambda root: None, "add the line"),
    RepoLevelCase("A bundle line for a file that is not in a copied folder fails.",
                  lambda lines: lines + ["../../x.mjs => skill-copies/one/x.mjs"], lambda root: None,
                  "names no file in a copied skill folder"),
    RepoLevelCase("A bundle line with two spaces after the arrow fails.",
                  lambda lines: lines + ["../../x.mjs =>  skill-copies/one/x.mjs"], lambda root: None,
                  "names no file in a copied skill folder"),
    RepoLevelCase("A bundle line with no space after the arrow fails.",
                  lambda lines: lines + ["../../x.mjs =>skill-copies/one/x.mjs"], lambda root: None,
                  "names no file in a copied skill folder"),
    RepoLevelCase("A bundle line with a ./ destination fails.",
                  lambda lines: lines + ["../../x.mjs => ./skill-copies/one/x.mjs"], lambda root: None,
                  "names no file in a copied skill folder"),
    RepoLevelCase("A bundle line whose destination folder is in another case fails.",
                  lambda lines: lines + ["../../x.mjs => Skill-Copies/one/SKILL.md"], lambda root: None,
                  "names no file in a copied skill folder"),
    RepoLevelCase("A bundle line whose destination uses backslashes fails.",
                  lambda lines: lines + ["../../x.mjs => skill-copies\\one\\x.mjs"], lambda root: None,
                  "names no file in a copied skill folder"),
    RepoLevelCase("A bundle line with a tab inside the destination folder name fails.",
                  add_bundle_line("skill-copies\t/one/SKILL.md"), lambda root: None, NAME_RULE),
    RepoLevelCase("A bundle line whose destination folder name ends in a dot fails.",
                  add_bundle_line("skill-copies./one/SKILL.md"), lambda root: None, NAME_RULE),
    RepoLevelCase("A bundle line whose destination folder name has a trailing space fails.",
                  add_bundle_line("skill-copies /one/SKILL.md"), lambda root: None, NAME_RULE),
    RepoLevelCase("A bundle line whose destination is a Windows reserved name fails.",
                  add_bundle_line("NUL"), lambda root: None, NAME_RULE),
    RepoLevelCase("A skill folder that is a link fails.",
                  lambda lines: lines, lambda root: (__import__("shutil").rmtree(root / "two"), (root / "two").symlink_to("one")),
                  "two: missing or is a link"),
    RepoLevelCase("A missing skill folder fails.", lambda lines: lines, lambda root: __import__("shutil").rmtree(root / "two"),
                  "two: missing"),
    RepoLevelCase("Two skills pinned to different commits fail, and the message names them.", lambda lines: lines,
                  lambda root: make_skill(root, "two", "b" * 40), "one aaaaaaa, two bbbbbbb"),
]

SETUP_CASES = [
    RepoLevelCase("A setup skill with no skill-copies entry passes.", lambda lines: lines, lambda root: None, ""),
    RepoLevelCase("A skill-copies folder in the setup skill fails.", lambda lines: lines, lambda root: None,
                  "setup/skill-copies: remove it", edit("skill-copies/one/SKILL.md", "x\n")),
    RepoLevelCase("A Skill-Copies folder in the setup skill fails, because case does not matter.",
                  lambda lines: lines, lambda root: None,
                  "setup/Skill-Copies: remove it", edit("Skill-Copies/one/SKILL.md", "x\n")),
    RepoLevelCase("A file named skill-copies in the setup skill fails.", lambda lines: lines, lambda root: None,
                  "setup/skill-copies: remove it", edit("skill-copies", "x\n")),
    RepoLevelCase("A skill-copies link in the setup skill fails, even when its target is missing.",
                  lambda lines: lines, lambda root: None,
                  "setup/skill-copies: remove it", lambda setup: (setup / "skill-copies").symlink_to("gone")),
    RepoLevelCase("A setup skill folder with a tab in its name fails.", lambda lines: lines, lambda root: None,
                  NAME_RULE, edit("skill-copies\t/one/SKILL.md", "x\n")),
    RepoLevelCase("A setup skill folder with a newline in its name fails.", lambda lines: lines, lambda root: None,
                  NAME_RULE, edit("skill-copies\n/one/SKILL.md", "x\n")),
    RepoLevelCase("A setup skill file whose name ends in a dot fails.", lambda lines: lines, lambda root: None,
                  NAME_RULE, edit("skill-copies.", "x\n")),
    RepoLevelCase("A nested setup skill file with backslashes in its name fails.", lambda lines: lines, lambda root: None,
                  NAME_RULE, edit(BACKSLASH_FILE, "x\n")),
    RepoLevelCase("A nested setup skill folder with a tab in its name fails.", lambda lines: lines, lambda root: None,
                  NAME_RULE, edit("templates/docs\t/a.md", "x\n")),
    RepoLevelCase("A nested setup skill file with a Windows reserved name and an extension fails.",
                  lambda lines: lines, lambda root: None, NAME_RULE, edit("templates/nul.txt", "x\n")),
    RepoLevelCase("A nested setup skill file whose name only starts like a reserved name passes.",
                  lambda lines: lines, lambda root: None, "", edit("templates/console.md", "x\n")),
]


class RepoLevelChecks(unittest.TestCase):
    def run_check(self, case: RepoLevelCase) -> list[str]:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            skills = root / "skills"
            names = ("one", "two")
            for name in names:
                make_skill(skills, name)
            good = [f"../{n}/{f} => skill-copies/{n}/{f}" for n in names for f in vp.copied_skill_files(skills / n)]
            case.skills(skills)
            setup = root / "setup"
            setup.mkdir()
            case.setup(setup)
            extras = setup / "bundle-extras.txt"
            extras.write_text("\n".join(case.extras(good)) + "\n", encoding="utf-8")
            with mock.patch.multiple(vp, ROOT=root, SKILLS_DIR=skills, SETUP_SKILL=setup, COPIED_SKILLS=names,
                                     BUNDLE_EXTRAS=extras, problems=[]), mock.patch("sys.stderr"):
                vp.check_copied_skills()
                return list(vp.problems)

    def assert_cases(self, cases: list[RepoLevelCase]) -> None:
        for case in cases:
            with self.subTest(case.name):
                found = self.run_check(case)
                if case.expected:
                    self.assertTrue(any(case.expected in problem for problem in found), found)
                else:
                    self.assertEqual(found, [])

    def test_each_case_reports_what_it_should(self):
        self.assert_cases(REPO_CASES)

    def test_the_setup_skill_holds_only_allowed_names(self):
        self.assert_cases(SETUP_CASES)


class BundleCase(NamedTuple):
    name: str  # one full sentence: what the case shows
    destinations: tuple[str, ...]  # one bundle-extras line each
    expected: str  # a part of the error it must raise, or "" for none
    files: tuple[str, ...] = ()  # files in the skill's own folder


BUNDLE_CASES = [
    BundleCase("Two different destinations pass.", ("copies/a.md", "copies/b.md"), ""),
    BundleCase("A destination with a backslash is refused.", ("copies\\a.md",), "not a backslash"),
    BundleCase("Two destinations that differ only by case are refused.", ("copies/a.md", "Copies/A.md"),
               "is listed twice"),
    BundleCase("A destination that differs from a skill file only by case is refused.", ("skill.md",),
               "matches a file in the skill folder", ("SKILL.md",)),
    BundleCase("A destination with a tab inside a folder name is refused.", ("copies\t/a.md",), NAME_RULE),
    BundleCase("A destination with a folder name that ends in a dot is refused.", ("copies./a.md",), NAME_RULE),
    BundleCase("A destination with a space inside a name is refused.", ("copies/a b.md",), NAME_RULE),
    BundleCase("A destination that is a Windows reserved name is refused.", ("NUL",), NAME_RULE),
    BundleCase("A nested skill file with backslashes in its name is refused.", (), NAME_RULE, (BACKSLASH_FILE,)),
    BundleCase("A nested skill folder with a tab in its name is refused.", (), NAME_RULE, ("templates/docs\t/a.md",)),
    BundleCase("A nested skill file with a Windows reserved name and an extension is refused.", (), NAME_RULE,
               ("templates/nul.txt",)),
    BundleCase("A nested skill file whose name only starts like a reserved name passes.", (), "", ("templates/console.md",)),
]


class BundleChecks(unittest.TestCase):
    def error_for(self, case: BundleCase) -> str:
        with tempfile.TemporaryDirectory() as tmp:
            skill = Path(tmp) / "skill"
            edit("../x.md", "x\n")(skill)
            edit("bundle-extras.txt", "".join(f"../x.md => {d}\n" for d in case.destinations))(skill)
            for file_name in case.files:
                edit(file_name, "x\n")(skill)
            try:
                with mock.patch.object(bundles, "DIST", Path(tmp)):
                    bundles.build(skill)
            except ValueError as error:
                return str(error)
            return ""

    def test_each_case_raises_what_it_should(self):
        for case in BUNDLE_CASES:
            with self.subTest(case.name):
                found = self.error_for(case)
                if case.expected:
                    self.assertIn(case.expected, found)
                else:
                    self.assertEqual(found, "")


if __name__ == "__main__":
    unittest.main()
