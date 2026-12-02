"""Tests for the workflow rules (workflow_rules.py) and the gate steps in
validate-plugins.py.

validate-plugins.py runs these itself. To run only them, from the repo root:

    python3 -m unittest discover -s scripts -p 'test_*.py'
"""

from __future__ import annotations

import importlib.util
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import workflow_rules as wr

HERE = Path(__file__).resolve().parent
# validate-plugins.py has a hyphen in its name, so it cannot be imported by name.
_spec = importlib.util.spec_from_file_location("validate_plugins", HERE / "validate-plugins.py")
vp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(vp)

SHA = "a" * 40  # any 40-hex value; not tied to the real pin in ci.yml
VERSION = " # v7.0.1"
CHECKOUT = f"actions/checkout@{SHA}{VERSION}"
PERSIST = "        with:\n          persist-credentials: false\n"
VALIDATE_JOB = "  validate:\n    name: validate"

GOOD = f"""\
name: ci
on:
  pull_request:
    branches: [main]
permissions:
  contents: read
jobs:
{VALIDATE_JOB}
    runs-on: ubuntu-latest
    steps:
      - uses: {CHECKOUT}
{PERSIST}      - run: python3 scripts/validate-plugins.py
"""
CHECKOUT_LINE = GOOD.splitlines().index(f"      - uses: {CHECKOUT}") + 1
NO_VALIDATE = GOOD.replace(VALIDATE_JOB, "  plugins:\n    name: plugins")


def swap(old: str, new: str, text: str = GOOD) -> str:
    """`text` with `old` replaced; fails loudly if `old` is not there."""
    assert old in text, f"{old!r} not in the text"
    return text.replace(old, new)


def job_setting(line: str) -> str:
    """GOOD with `line` added to the validate job, before runs-on."""
    return swap("    runs-on:", f"{line}\n    runs-on:")


class WorkflowRules(unittest.TestCase):
    def assertFlags(self, text: str, needle: str):
        out = [msg for _, msg in wr.workflow_problems(text)]
        self.assertTrue(any(needle in m for m in out), out)

    def assertClean(self, text: str):
        self.assertEqual(wr.workflow_problems(text), [])

    def assertHasValidateJob(self, text: str):
        self.assertEqual(wr.ci_job_problems(text), [])

    def assertNoValidateJob(self, text: str):
        self.assertTrue(wr.ci_job_problems(text))

    def test_good_workflow_passes(self):
        self.assertClean(GOOD)
        self.assertHasValidateJob(GOOD)

    def test_repo_ci_workflow_passes(self):
        text = (HERE.parent / ".github" / "workflows" / "ci.yml").read_text()
        self.assertClean(text)
        self.assertHasValidateJob(text)

    # pinning
    def test_tag_ref_fails(self):
        self.assertFlags(swap(f"@{SHA}{VERSION}", "@v7"), "not pinned")

    def test_short_sha_fails(self):
        self.assertFlags(swap(SHA, SHA[:12]), "not pinned")

    def test_quoted_tag_ref_fails(self):
        self.assertFlags(swap(CHECKOUT, "'actions/checkout@main'"), "not pinned")

    def test_double_quoted_pinned_ref_passes(self):
        self.assertClean(swap(CHECKOUT, f'"actions/checkout@{SHA}"{VERSION}'))

    def test_missing_version_comment_fails(self):
        self.assertFlags(swap(VERSION, ""), "comment")

    def test_comment_without_space_fails(self):
        self.assertFlags(swap(VERSION, "# v7.0.1"), "cannot read")

    def test_third_party_owner_fails(self):
        self.assertFlags(swap("actions/checkout@", "someone/checkout@"), "allowed owner")

    def test_github_owner_allowed(self):
        self.assertClean(GOOD + f"      - uses: github/codeql-action/init@{SHA} # v3.0.0\n")

    def test_docker_action_fails(self):
        self.assertFlags(swap(CHECKOUT, "docker://alpine:3"), "not pinned")

    def test_local_action_fails(self):
        self.assertFlags(GOOD + "      - uses: ./.github/actions/x\n", "local action")

    def test_reusable_workflow_fails(self):
        self.assertFlags(GOOD + f"  other:\n    uses: actions/x/.github/workflows/y.yml@{SHA} # v1\n",
                         "reusable workflow")

    def test_flow_style_uses_fails(self):
        self.assertFlags(GOOD + "      - {uses: someone/evil@v1}\n", "cannot read")
        self.assertFlags(GOOD + '      - {name: "a #", uses: someone/evil@main}\n', "cannot read")

    def test_quoted_uses_key_fails(self):
        self.assertFlags(GOOD + '      - "uses": someone/evil@v1\n', "cannot read")

    # triggers
    def test_pull_request_target_fails(self):
        self.assertFlags(swap("  pull_request:", "  pull_request_target:"), "pull_request_target")

    def test_flow_trigger_after_hash_in_string_fails(self):
        self.assertFlags(swap("on:\n  pull_request:\n    branches: [main]\n",
                              'on: {push: {branches: ["a #"]}, pull_request_target: {}}\n'),
                         "pull_request_target")

    def test_workflow_run_fails(self):
        self.assertFlags(swap("  pull_request:", "  workflow_run:"), "workflow_run")

    def test_commented_pull_request_target_ignored(self):
        self.assertClean("# pull_request_target is banned\n" + GOOD)

    # escapes
    def test_hex_escape_fails(self):
        self.assertFlags(swap("  pull_request:", '  "pull_request_t\\x61rget":'), "escape")

    def test_line_join_fails(self):
        self.assertFlags(GOOD + '      - run: "echo a\\\n          b"\n', "escape")

    # permissions
    def test_missing_permissions_fails(self):
        self.assertFlags(swap("permissions:\n  contents: read\n", ""), "no top-level")

    def test_commented_out_workflow_fails(self):
        text = "\n".join("# " + line for line in GOOD.splitlines())
        self.assertFlags(text, "no top-level")
        self.assertNoValidateJob(text)

    def test_extra_permission_fails(self):
        self.assertFlags(swap("  contents: read\n", "  contents: read\n  pull-requests: read\n"), "exactly")

    def test_read_all_fails(self):
        out = [m for _, m in wr.workflow_problems(swap("permissions:\n  contents: read", "permissions: read-all"))]
        self.assertTrue(any("exactly" in m and "read-all" in m for m in out), out)

    def test_equivalent_permissions_pass(self):
        self.assertClean(swap("  contents: read\n", "  contents: 'read'  # least privilege\n"))
        self.assertClean(swap("permissions:\n  contents: read", "permissions: { contents: read }"))

    def test_job_permissions_fail(self):
        self.assertFlags(job_setting("    permissions: read-all"), "below the top level")
        self.assertFlags(job_setting("    permissions:\n      contents: >-\n        write"), "below the top level")

    def test_job_write_permission_fails(self):
        self.assertFlags(job_setting("    permissions:\n      contents: write"), "write access")
        self.assertFlags(job_setting("    permissions:\n      contents: 'write' # x"), "write access")
        self.assertFlags(job_setting("    permissions: write-all"), "write access")

    def test_write_in_a_step_name_passes(self):
        self.assertClean(GOOD + "      - name: write the bundle\n        run: write-docs\n")

    # secrets and untrusted data
    def test_secret_fails(self):
        self.assertFlags(GOOD + "        env:\n          T: ${{ secrets.TOKEN }}\n", "secrets")

    def test_tojson_secrets_fails(self):
        self.assertFlags(GOOD + "      - run: echo '${{ toJSON(secrets) }}'\n", "secrets")

    def test_secret_after_brace_fails(self):
        self.assertFlags(GOOD + "        env:\n          T: ${{ format('{0}', secrets.X) }}\n", "secrets")

    def test_secrets_inherit_fails(self):
        self.assertFlags(GOOD + "  other:\n    secrets: inherit\n", "secrets")

    def test_event_data_fails(self):
        self.assertFlags(GOOD + '      - run: echo "${{ github.event.pull_request.title }}"\n', "github.event")
        self.assertFlags(GOOD + '      - run: echo "${{ github.head_ref }}"\n', "github.event")

    def test_event_name_passes(self):
        self.assertClean(GOOD + "        if: ${{ github.event_name == 'push' }}\n")

    # checkout
    def test_checkout_without_persist_credentials_fails(self):
        self.assertFlags(swap(PERSIST, ""), "persist-credentials")

    def test_persist_credentials_in_a_later_step_does_not_count(self):
        self.assertFlags(swap(PERSIST, f"      - run: echo\n{PERSIST}"), "persist-credentials")

    def test_persist_credentials_outside_with_does_not_count(self):
        self.assertFlags(swap(PERSIST, PERSIST.replace("with:", "env:")), "persist-credentials")

    def test_named_checkout_step_passes(self):
        self.assertClean(swap(f"      - uses: {CHECKOUT}", f"      - name: checkout\n        uses: {CHECKOUT}"))

    # the validate job
    def test_missing_validate_job_fails(self):
        self.assertNoValidateJob(NO_VALIDATE)

    def test_validate_outside_jobs_fails(self):
        self.assertNoValidateJob(swap("on:\n", f"on:\n{VALIDATE_JOB}\n", NO_VALIDATE))

    def test_validate_job_any_indent_and_quotes_passes(self):
        self.assertHasValidateJob(GOOD.replace("\n  ", "\n    ").replace("name: validate", 'name: "validate"'))


class CheckWorkflows(unittest.TestCase):
    def run_check(self, files: dict[str, str]) -> list[str]:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            wf = root / ".github" / "workflows"
            wf.mkdir(parents=True)
            for name, text in files.items():
                (wf / name).write_text(text)
            with mock.patch.multiple(vp, ROOT=root, WORKFLOWS=wf, CI_WORKFLOW=wf / "ci.yml",
                                     problems=[]):
                vp.check_workflows()
                return list(vp.problems)

    def test_good_repo_passes(self):
        self.assertEqual(self.run_check({"ci.yml": GOOD}), [])

    def test_missing_ci_fails(self):
        out = self.run_check({"other.yml": GOOD})
        self.assertTrue(any("ci.yml: missing" in p for p in out), out)

    def test_yaml_extension_scanned(self):
        out = self.run_check({"ci.yml": GOOD, "x.yaml": swap(VERSION, "")})
        self.assertTrue(any(p.startswith(f".github/workflows/x.yaml:{CHECKOUT_LINE}: ") for p in out), out)

    def test_validate_job_required_only_in_ci(self):
        self.assertEqual(self.run_check({"ci.yml": GOOD, "x.yml": NO_VALIDATE}), [])


PASSING_TEST = "import unittest\n\nclass T(unittest.TestCase):\n    def test_ok(self):\n        pass\n"


class RunSkillTests(unittest.TestCase):
    """run_skill_tests runs each plugins/*/skills/*/scripts/tests folder."""

    CASES = [
        ("passing tests", {"test_a.py": PASSING_TEST}, None),
        ("failing test", {"test_a.py": PASSING_TEST.replace("pass", "self.fail('boom')")},
         "tests failed"),
        ("no tests", {"helper.py": "X = 1\n"}, "found no tests"),
    ]

    def run_check(self, files: dict[str, str]) -> list[str]:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tests = root / "plugins" / "p" / "skills" / "s" / "scripts" / "tests"
            tests.mkdir(parents=True)
            for name, text in files.items():
                (tests / name).write_text(text)
            with mock.patch.multiple(vp, ROOT=root, problems=[]):
                vp.run_skill_tests()
                return list(vp.problems)

    def test_outcomes(self):
        for label, files, needle in self.CASES:
            with self.subTest(label):
                found = self.run_check(files)
                self.assertEqual([needle in p for p in found], [True] if needle else [], found)


class CheckManifest(unittest.TestCase):
    ENTRY = {"name": "p", "version": "1.0.0", "description": "Does a thing."}
    ENTRY_NO_DESCRIPTION = {"name": "p", "version": "1.0.0"}
    NO_DESCRIPTION = ["./plugins/p: plugin.json has no description (it must be a non-empty string)"]

    def run_check(self, entry: dict, manifest: dict) -> list[str]:
        with mock.patch.object(vp, "problems", []):
            vp.check_manifest("./plugins/p", entry, manifest)
            return list(vp.problems)

    def test_matching_manifest_passes(self):
        self.assertEqual(self.run_check(self.ENTRY, dict(self.ENTRY)), [])

    def test_different_description_fails_and_points_at_the_difference(self):
        out = self.run_check(self.ENTRY, {**self.ENTRY, "description": "Does another thing."})
        self.assertEqual(len(out), 1, out)
        self.assertIn("description does not match its .claude-plugin/marketplace.json entry", out[0])
        self.assertIn("first differ at character 7", out[0])
        self.assertIn("plugin.json:      'Does another thing.'", out[0])
        self.assertIn("marketplace.json: 'Does a thing.'", out[0])

    def test_whitespace_difference_fails_and_shows_it(self):
        out = self.run_check(self.ENTRY, {**self.ENTRY, "description": "Does a thing. "})
        self.assertEqual(len(out), 1, out)
        self.assertIn("first differ at character 14", out[0])
        self.assertIn("'Does a thing. '", out[0])

    def test_long_description_is_cut_around_the_difference(self):
        long = "x" * 200 + "a" + "y" * 200
        out = self.run_check({**self.ENTRY, "description": long},
                             {**self.ENTRY, "description": long.replace("a", "b")})
        self.assertEqual(len(out), 1, out)
        self.assertIn("first differ at character 201", out[0])
        self.assertIn("...'" + "x" * 30 + "b" + "y" * 29 + "'...", out[0])
        self.assertLess(len(out[0]), 400)

    def test_missing_manifest_description_reported_once(self):
        self.assertEqual(self.run_check(self.ENTRY, self.ENTRY_NO_DESCRIPTION), self.NO_DESCRIPTION)

    def test_blank_manifest_description_reported_once(self):
        out = self.run_check(self.ENTRY, {**self.ENTRY, "description": "  "})
        self.assertEqual(out, self.NO_DESCRIPTION)

    def test_non_string_description_reported_not_crashed(self):
        for value in (None, 42, ["Does a thing."]):
            out = self.run_check(self.ENTRY, {**self.ENTRY, "description": value})
            self.assertEqual(out, self.NO_DESCRIPTION, value)

    def test_non_string_entry_description_fails(self):
        out = self.run_check({**self.ENTRY, "description": None}, dict(self.ENTRY))
        self.assertEqual(len(out), 1, out)
        self.assertIn("entry None, which is not a string", out[0])

    def test_entry_without_description_skips_the_match(self):
        self.assertEqual(self.run_check(self.ENTRY_NO_DESCRIPTION, dict(self.ENTRY)), [])

    def test_different_version_fails(self):
        out = self.run_check(self.ENTRY, {**self.ENTRY, "version": "1.0.1"})
        self.assertEqual(out, [
            "./plugins/p: plugin.json version '1.0.1' does not match its "
            ".claude-plugin/marketplace.json entry '1.0.0'; "
            "decide which is current and copy it to the other file"
        ])

    def test_different_name_fails(self):
        out = self.run_check(self.ENTRY, {**self.ENTRY, "name": "q"})
        self.assertEqual(out, [
            "./plugins/p: plugin.json name 'q' does not match its "
            ".claude-plugin/marketplace.json entry 'p'; rename one so they match"
        ])


class CheckTerms(unittest.TestCase):
    TERM = "One Behaviour"

    def run_check(self, text: str | None, terms: tuple[str, ...] = (TERM,)) -> list[str]:
        """check_terms on one file holding `text` (None: no file) that must contain `terms`."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / "rules.md"
            if text is not None:
                path.write_text(text)
            with mock.patch.multiple(vp, ROOT=root, problems=[]):
                vp.check_terms({path: list(terms)}, "test rule")
                return list(vp.problems)

    def test_term_present_in_any_case_passes(self):
        for text in ("one behaviour", "ONE BEHAVIOUR", "x One Behaviour y"):
            with self.subTest(text=text):
                self.assertEqual(self.run_check(text), [])

    def test_missing_term_names_file_term_and_rule(self):
        self.assertEqual(self.run_check("two behaviours"),
                         ["rules.md: must contain 'One Behaviour' (any case), part of the test rule"])

    def test_only_the_missing_term_is_reported(self):
        self.assertEqual(self.run_check("alpha only", ("alpha", "beta")),
                         ["rules.md: must contain 'beta' (any case), part of the test rule"])

    def test_missing_file_fails(self):
        self.assertEqual(self.run_check(None), ["rules.md: missing"])


A11Y_TOOL = vp.A11Y_PREFIX + "get_specialist"
WORK_TOOLS = "Read, Edit, Write, Grep, Glob, Bash, Skill"
READ_TOOLS = "Read, Grep, Glob, Bash"


def frontmatter(tools_line: str, extra: str = "") -> str:
    """A raw frontmatter block, as agent_tool_problems reads it."""
    return f"name: x\ndescription: d\n{tools_line}\n{extra}model: sonnet"


class AgentToolProblems(unittest.TestCase):
    """agent_tool_problems keeps every agent on one plain tools: allow-list with no tracker named."""

    PASSING = [
        ("work agent with file tools", "implementer-engine", frontmatter(f"tools: {WORK_TOOLS}")),
        ("read-only agent without file tools", "correctness-critic", frontmatter(f"tools: {READ_TOOLS}")),
        ("read-only agent with accessibility tools", "accessibility-critic",
         frontmatter(f"tools: {READ_TOOLS}, {A11Y_TOOL}")),
        ("work agent that starts agents", "pr-finisher", frontmatter(f"tools: {WORK_TOOLS}, Agent")),
    ]
    FAILING = [
        ("no tools line", "lookup", frontmatter(""), "exactly one `tools:` line"),
        ("blank tools line", "lookup", frontmatter("tools: "), "exactly one `tools:` line"),
        ("tools line followed by another key", "lookup", frontmatter("tools:"), "exactly one `tools:` line"),
        ("two tools lines", "lookup", frontmatter(f"tools: {READ_TOOLS}", "tools: Edit\n"),
         "exactly one `tools:` line"),
        ("block list", "lookup", frontmatter("tools:\n  - Read\n  - Edit"), "exactly one `tools:` line"),
        ("flow list", "lookup", frontmatter("tools: [Read, Edit]"), "'[Read' is not one"),
        ("quoted list", "lookup", frontmatter('tools: "Read, Edit"'), "'\"Read' is not one"),
        ("comment after a tool", "lookup", frontmatter("tools: Read # Edit"), "'Read # Edit' is not one"),
        ("tools continued on the next line", "spec-critic", frontmatter(f"tools: {READ_TOOLS}", "  , Edit\n"),
         "not another key"),
        ("deny-list instead of allow-list", "implementer-engine",
         frontmatter(f"tools: {WORK_TOOLS}", "disallowedTools: NotebookEdit\n"), "disallowedTools"),
        ("tracker tool named", "ticket-writer",
         frontmatter(f"tools: {READ_TOOLS}, mcp__tracker__get_ticket"), "mcp__tracker__get_ticket"),
        ("whole MCP server named", "implementer-engine", frontmatter(f"tools: {WORK_TOOLS}, mcp__tracker__*"),
         "'mcp__tracker__*' is not one"),
        *[(f"read-only agent with {tool}", "spec-critic", frontmatter(f"tools: {READ_TOOLS}, {tool}"),
           f"holds {tool}") for tool in vp.READ_ONLY_FORBIDDEN],
    ]

    def test_allowed_tool_sets_pass(self):
        for label, name, block in self.PASSING:
            with self.subTest(label):
                self.assertEqual(vp.agent_tool_problems(name, block), [])

    def test_each_problem_is_named(self):
        for label, name, block, needle in self.FAILING:
            with self.subTest(label):
                found = vp.agent_tool_problems(name, block)
                self.assertTrue(any(needle in p for p in found), found)


class RepoChecks(unittest.TestCase):
    """Each repo-wide check passes on this repo as it is."""

    CHECKS = [
        ("unit-test rule", vp.check_unit_test_rule),
        ("rules for agents that edit files", vp.check_file_editing_rules),
        ("agent tool policy", lambda: vp.check_agent_tool_policy(vp.load_agents())),
        ("agent rule lines", lambda: vp.check_agent_rule_lines(vp.load_agents())),
        ("ticketing tool setting", vp.check_tracker_setting),
        ("merge policy", vp.check_merge_policy),
        ("rule for asks a board click cannot resolve", vp.check_chat_asks),
        ("no Board Router, pings or chatWaiting", vp.check_board_router_retired),
        ("review level rule", vp.check_review_levels),
        ("status scripts and model rule", vp.check_status_scripts_and_models),
        ("merge and cleanup check scripts", vp.check_merge_scripts),
        ("one-chat-per-ticket rule", vp.check_ticket_chats),
        ("accessibility-agents rules", lambda: vp.check_accessibility_agents(vp.load_agents())),
    ]

    def test_repo_passes(self):
        for label, check in self.CHECKS:
            with self.subTest(label), mock.patch.object(vp, "problems", []):
                check()
                self.assertEqual(vp.problems, [])


class MergeScriptLinks(unittest.TestCase):
    """Each repo copy of a merge script must be a link to the setup skill's file."""

    def test_copy_that_is_not_a_link_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            copy = Path(tmp) / "merge-check.mjs"
            copy.write_text("")
            links = {copy: vp.SETUP_SKILL / "scripts" / "merge-check.mjs"}
            with mock.patch.multiple(vp, problems=[], REPO_MERGE_SCRIPT_LINKS=links, MERGE_SCRIPT_TERMS={},
                                     rel=lambda path: path):
                vp.check_merge_scripts()
                self.assertEqual(vp.problems, [f"{copy}: must be a link to {links[copy]}"])


ROSTER_AGENT_NAMES = {p.stem for p in (vp.AGENT_ROSTER / "agents").glob("*.md")}


class TrackerSetting(unittest.TestCase):
    def test_every_read_only_agent_exists(self):
        self.assertEqual(vp.READ_ONLY_AGENTS - ROSTER_AGENT_NAMES, set())

    def test_every_critic_is_read_only(self):
        critics = {name for name in ROSTER_AGENT_NAMES if name.endswith(("-critic", "-reviewer"))}
        self.assertEqual(critics - vp.READ_ONLY_AGENTS, set())

    def test_agent_without_a_rule_line_fails(self):
        for rule, (line, _) in vp.AGENT_RULE_LINES.items():
            with self.subTest(rule), mock.patch.object(vp, "problems", []):
                others = "\n".join(other for other, _ in vp.AGENT_RULE_LINES.values() if other != line)
                path = vp.AGENT_ROSTER / "agents" / "lookup.md"
                vp.check_agent_rule_lines([vp.Agent(path, f"No {rule} here.\n{others}\n", "", [])])
                self.assertEqual([rule in p and line in p for p in vp.problems], [True], vp.problems)

    def test_repo_issue_tracker_that_drifts_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            drifted = Path(tmp) / "issue-tracker.md"
            drifted.write_text(vp.ISSUE_TRACKER_TEMPLATE.read_text() + "\nAn extra line.\n")
            with mock.patch.multiple(vp, ROOT=Path(tmp), REPO_ISSUE_TRACKER=drifted, TRACKER_POINTERS={},
                                     ISSUE_TRACKER_TEMPLATE=vp.ISSUE_TRACKER_TEMPLATE, problems=[]), \
                    mock.patch.object(vp, "rel", lambda p: p):
                vp.check_tracker_setting()
                self.assertTrue(any("must equal" in p for p in vp.problems), vp.problems)


class FileEditingRules(unittest.TestCase):
    """The stop, report and push-check rules stay in every agent that edits files (#63)."""

    LINES = [line for line, _ in vp.FILE_EDITING_RULES.values()]

    def run_check(self, texts):
        with mock.patch.object(vp, "problems", []), mock.patch.object(vp, "read_or_fail", lambda p: texts(p)):
            vp.check_file_editing_rules()
            return list(vp.problems)

    def full_text(self, path):
        lines = self.LINES if path.parent == vp.AGENT_ROSTER / "agents" else []
        return "\n".join([*vp.FILE_EDITING_RULE_TERMS.get(path, []), *lines]) + "\n"

    def test_every_agent_with_edit_is_covered(self):
        with_edit = {a.path.stem for a in vp.load_agents()
                     if a.path.parent == vp.AGENT_ROSTER / "agents" and set(vp.FILE_WRITE_TOOLS) & set(a.tools)}
        self.assertEqual(set(vp.FILE_EDITING_AGENTS), with_edit)

    def test_complete_files_pass(self):
        self.assertEqual(self.run_check(self.full_text), [])

    def test_an_agent_missing_a_rule_is_reported(self):
        for name in vp.FILE_EDITING_AGENTS:
            for rule, (line, _) in vp.FILE_EDITING_RULES.items():
                path = vp.AGENT_ROSTER / "agents" / f"{name}.md"
                with self.subTest(agent=name, rule=rule):
                    problems = self.run_check(
                        lambda p: self.full_text(p).replace(line, "") if p == path else self.full_text(p))
                    self.assertEqual([rule in x and line in x and str(vp.rel(path)) in x for x in problems], [True],
                                     problems)

    def test_a_missing_agent_file_is_reported_without_a_crash(self):
        path = vp.AGENT_ROSTER / "agents" / "copy-writer.md"
        with mock.patch.object(vp, "problems", []), mock.patch.object(
                vp, "read_or_fail", lambda p: None if p == path else self.full_text(p)):
            vp.check_file_editing_rules()
            self.assertEqual(vp.problems, [])

    def test_a_line_that_drifts_in_case_is_reported(self):
        path = vp.AGENT_ROSTER / "agents" / "copy-writer.md"
        problems = self.run_check(lambda p: self.full_text(p).replace("HEAD --not", "head --not")
                                  if p == path else self.full_text(p))
        self.assertEqual(len(problems), 1, problems)

    def test_a_missing_term_is_reported(self):
        for path, terms in vp.FILE_EDITING_RULE_TERMS.items():
            for term in terms:
                with self.subTest(file=vp.rel(path), term=term):
                    problems = self.run_check(
                        lambda p: self.full_text(p).replace(term, "") if p == path else self.full_text(p))
                    self.assertEqual(problems, [f"{vp.rel(path)}: must contain {term!r} (any case), "
                                                "part of the rules for agents that edit files"])


@unittest.skipUnless(shutil.which("git"), "needs git")
class PushCheckCommand(unittest.TestCase):
    """The documented push check lists the files of every unpushed commit (#63)."""

    @staticmethod
    def env():
        """No inherited GIT_* variable (GIT_DIR would aim the fixture at a real repo) and no user config."""
        return {
            **{k: v for k, v in os.environ.items() if not k.startswith("GIT_")},
            "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com",
            "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com",
            "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1",
        }

    def git(self, cwd, *args):
        return subprocess.run(["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True,
                              env=self.env()).stdout

    def listed(self, work):
        self.git(work, *vp.PUSH_CHECK_FETCH.split()[1:])
        out = self.git(work, *vp.PUSH_CHECK_LOG.split()[1:])
        return sorted(line.split("\t", 1)[1] for line in out.splitlines() if "\t" in line)

    def commit(self, work, name, text="x", remove=False):
        if remove:
            self.git(work, "rm", "-q", name)
        else:
            (work / name).write_text(text)
            self.git(work, "add", name)
        self.git(work, "commit", "-qm", name)

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.git(root, "init", "-q", "--bare", "-b", "main", "origin.git")
        self.git(root, "clone", "-q", "origin.git", "work")
        self.work = root / "work"
        self.git(self.work, "checkout", "-qb", "main")
        self.commit(self.work, "base")
        self.git(self.work, "push", "-q", "origin", "main")
        self.git(self.work, "checkout", "-qb", "feat")

    def test_a_file_added_then_removed_is_listed(self):
        self.commit(self.work, "secret.env")
        self.commit(self.work, "secret.env", remove=True)
        self.assertEqual(self.listed(self.work), ["secret.env", "secret.env"])

    def test_a_pushed_commit_is_not_listed(self):
        self.commit(self.work, "a")
        self.git(self.work, "push", "-q", "origin", "feat")
        self.assertEqual(self.listed(self.work), [])

    def test_a_file_added_in_a_merge_commit_is_listed(self):
        self.commit(self.work, "mine")
        self.git(self.work, "checkout", "-q", "main")
        self.commit(self.work, "theirs")
        self.git(self.work, "push", "-q", "origin", "main")
        self.git(self.work, "checkout", "-q", "feat")
        self.git(self.work, "merge", "-q", "--no-commit", "--no-ff", "origin/main")
        self.commit(self.work, "evil")
        self.assertEqual(self.listed(self.work), ["evil", "mine"])

    def test_a_commit_on_a_branch_deleted_on_origin_is_listed(self):
        self.commit(self.work, "a")
        self.git(self.work, "push", "-q", "origin", "feat")
        self.git(Path(self.tmp.name) / "origin.git", "update-ref", "-d", "refs/heads/feat")
        self.assertEqual(self.listed(self.work), ["a"])

    def test_the_fixture_ignores_an_inherited_git_dir(self):
        with mock.patch.dict(os.environ, {"GIT_DIR": str(Path(self.tmp.name) / "origin.git")}):
            self.assertNotIn("GIT_DIR", self.env())

    def test_a_clean_merge_of_main_lists_nothing_of_main(self):
        self.commit(self.work, "mine")
        self.git(self.work, "checkout", "-q", "main")
        self.commit(self.work, "theirs")
        self.git(self.work, "push", "-q", "origin", "main")
        self.git(self.work, "checkout", "-q", "feat")
        self.git(self.work, "merge", "-q", "--no-edit", "origin/main")
        self.assertEqual(self.listed(self.work), ["mine"])


ASK_LINE = "- **Merge policy:** `ask`"
ASK_AGENTS = "- **Merge policy: ask.** It is set in git-workflow.md."
SQUASH_LINE = "- **Merge style:** `squash`"
SQUASH_AGENTS = "- **PRs merge in the repo's merge style: squash.**"
BAD_POLICY = [(vp.GIT_WORKFLOW, "needs exactly one '- **Merge policy:** `ask|auto`' line")]
BAD_POLICY_AGENTS = [(vp.REPO_AGENTS_MD, 'must say "Merge policy: ask." exactly once, the value git-workflow.md sets')]
POLICY = ("Merge policy", vp.MERGE_POLICIES, "ask", "the safe default")
STYLE = ("Merge style", vp.MERGE_STYLES, "squash", "the style the ruleset template allows")
MERGE_ROW = 'Add a board row: type "merge N" once the PR is ready'


class WorkflowSetting(unittest.TestCase):
    # (case, setting, git-workflow.md text, AGENTS.md text, expected problems)
    CASES = [
        ("policy line and matching AGENTS.md pass", POLICY, f"x\n{ASK_LINE}\ny", ASK_AGENTS, []),
        ("missing policy line fails", POLICY, "no policy here", ASK_AGENTS, BAD_POLICY),
        ("two policy lines fail", POLICY, f"{ASK_LINE}\n{ASK_LINE}", ASK_AGENTS, BAD_POLICY),
        ("unknown policy fails", POLICY, "- **Merge policy:** `sometimes`", ASK_AGENTS, BAD_POLICY),
        ("a line with trailing text is not a policy line", POLICY, f"{ASK_LINE}\n{ASK_LINE} or auto", ASK_AGENTS, []),
        ("auto as the shipped default fails", POLICY, "- **Merge policy:** `auto`", "- **Merge policy: auto.**",
         [(vp.GIT_WORKFLOW, "the Merge policy line says 'auto'. This file is the shipped template, "
                            "which must say 'ask' (the safe default). Set it back to 'ask'.")]),
        ("AGENTS.md naming another policy fails", POLICY, ASK_LINE, "- **Merge policy: auto.**", BAD_POLICY_AGENTS),
        ("AGENTS.md naming two policies fails", POLICY, ASK_LINE, ASK_AGENTS + "\n- **Merge policy: auto.**",
         BAD_POLICY_AGENTS),
        ("empty AGENTS.md fails", POLICY, ASK_LINE, "", BAD_POLICY_AGENTS),
        ("style line and matching AGENTS.md pass", STYLE, SQUASH_LINE, SQUASH_AGENTS, []),
        ("style other than the ruleset's fails", STYLE, "- **Merge style:** `rebase`",
         "- **PRs merge in the repo's merge style: rebase.**",
         [(vp.GIT_WORKFLOW, "the Merge style line says 'rebase'. This file is the shipped template, "
                            "which must say 'squash' (the style the ruleset template allows). Set it back to 'squash'.")]),
    ]

    def test_setting_problems(self):
        for case, (name, allowed, default, source), workflow, agents_md, expected in self.CASES:
            with self.subTest(case):
                self.assertEqual(vp.setting_problems(name, allowed, default, source, workflow, agents_md), expected)


# (line, whether it puts a merge ask on the board)
MERGE_ON_BOARD_CASES = [
    ('every task, including "merge N" requests and hosting choices', True),
    ('"Type `merge 42` in chat to merge PR 42"', True),
    (MERGE_ROW, True),
    ('The one exception is "merge N": ask for it in chat only', False),
    ('"PR 42 is ready. Type `merge 42` to merge it."', False),
    ('ask for "merge N" in this chat only, never on the board', False),
    # a known limit: a line with never, except or not is let through
    ('Add a board row for merge 42; do not skip it', False),
]


def scan(check, agents_text: str, docs: dict[str, str] | None = None) -> list[str]:
    """Run `check` with a temp AGENTS.md and `docs` (name -> text) as the only rule docs.
    Returns the problems the check reported."""
    with tempfile.TemporaryDirectory() as tmp:
        agents = Path(tmp) / "AGENTS.md"
        agents.write_text(agents_text + "\n", encoding="utf-8")
        paths = []
        for name, text in (docs or {}).items():
            paths.append(Path(tmp) / name)
            paths[-1].write_text(text + "\n", encoding="utf-8")
        with mock.patch.multiple(vp, problems=[], REPO_AGENTS_MD=agents, repo_docs=lambda suffixes: paths,
                                 rel=lambda path: path.name):
            check()
            return list(vp.problems)


def scan_chat_asks(agents_text: str, docs: dict[str, str] | None = None) -> list[str]:
    """check_chat_asks on temp docs only: no file is held to the rule's terms."""
    return scan(lambda: vp.check_chat_asks(terms={}), agents_text, docs)


class MergeOnBoardScan(unittest.TestCase):
    def test_doc_with_a_merge_row_is_reported(self):
        self.assertIn(f"doc.md:1: {vp.MERGE_ON_BOARD_MESSAGE}", scan_chat_asks(ASK_AGENTS, {"doc.md": MERGE_ROW}))


OLD_RULE_LINE = "- **Every ask for Eli goes on the Asks board, except a merge.**"


# (line, whether it states the review rule before #71: every reviewer, two rounds)
OLD_ROUNDS_RULE_CASES = [
    ("A PR gets at most two rounds of review.", True),
    ("Rounds: 1 goes in the record as `Rounds: 1`", True),
    ("record `Owner allowed round 3: <when and where>`", True),
    ("run the catch-up set on its remerge diff", True),
    ("Run every reviewer in the table below on every PR.", True),
    ("A PR gets one round of review, then a fix check.", False),
    ("record `Owner allowed fix check 2: <when and where>`", False),
    ("allowing a third review round, changing the merge policy", True),
    ("open a PR or run a third round, a deploy", True),
    ("allowing a second fix check, changing the merge policy", False),
    ("Run every reviewer the level needs.", False),
]

# (line, whether it states the rule before #33: every ask on the board)
OLD_BOARD_RULE_CASES = [
    (OLD_RULE_LINE, True),
    ("Every question to the owner goes on the Asks board (use the `asks-board` skill)", True),
    ("every ask for the owner goes on the owner's Asks board, except \"merge N\"", True),
    ('The one exception is "merge N": ask for it in chat only', True),
    ("- Every other step only the user can do in chat gets its own `open` row.", True),
    ("put every ask for the owner on the Asks board, pass on results", True),
    ("add every question for the owner to the Asks board first, then ask it in chat.", True),
    ("- From here on, add every question for the owner to the board first, under this project.", True),
    ("Every question, decision, approval, review request or task for the user gets a row, not only a line", True),
    ("1. Asks Eli on the Asks board for a yes, then files a ticket for the bump.", True),
    ("any open security-critic finding goes to the owner as a `decide` ask on the Asks board, and the PR waits.",
     True),
    ("Every ask for the owner goes on the board, except a merge.", True),
    ("asking the owner (every ask on the Asks board except \"merge N\", which goes in chat)", True),
    ("holds every open ask, one tab per project.", True),
    ("Every question, decision, approval, review request or task gets a row, such as a merge.", True),
    ("Put an ask for Eli on the Asks board only when a board click can resolve it.", False),
    ("Put every ask a board click can resolve on the Asks board.", False),
    ("Add every question a board click can resolve to the board first.", False),
    ("Every ask a board click can resolve goes on the Asks board.", False),
    ("put each ask for the owner on the Asks board or in chat as rule 2 says", False),
    ("Every such question, decision, approval, review request or task gets a row", False),
    ("send it to the owner as a `decide` ask on the Asks board with options A and B", False),
    ("the coordinator puts it on the Asks board, and any other agent reports it", False),
    ("Every ask on the list. It goes on the Asks board later.", False),
]

# (line, whether it brings back the board before #77: router, pings, sweeps, chatWaiting)
OLD_BOARD_ROUTER_CASES = [
    ("- Only the Board Router watches the board for live pings; a coordinator never does.", True),
    ("Handle a ping as the `asks-board` skill's section says.", True),
    ("add a test ask, so the owner can check the ping reaches you.", True),
    ("- **Startup sweep.** Each time the router chat starts or resumes:", True),
    ("Also run a backup sweep on a slow timer (every 30 minutes) to catch missed pings.", True),
    ("At each check-in (each turn where you report to the user, and on any hourly check):", True),
    ("5. Set your route's `chatWaiting` to the number of chat-only asks still waiting.", True),
    ("The header shows \"N waiting on you in your chats\".", True),
    ("Seed the `routes` collection with `ArtifactData` `batch`, or `set`, collection `routes`.", True),
    ("Then reply in the ask's thread with one short line on what you did.", True),
    ("A coordinator checks the board only when it starts and each time the owner messages it.", False),
    ("To wake a closed chat, the owner opens it and says \"check board\".", False),
    ("Old `routes` rows and `chatWaiting` fields can stay, as nothing reads them.", False),
    ("A broad add (`git add -A`) can be right in a generated sweep, but still check the file list.", False),
    ("Use in the PR review gate when the diff touches app logic, API routes, the store.", False),
    ("- **A coordinator chat routes work.** It hands off every task.", False),
]

# (line, whether it names a dropped tool)
RETIRED_A11Y_CASES = [
    ("   - Run `run_axe_scan`.", True),
    (f"tools: Read, {vp.A11Y_PREFIX}run_axe_scan, Bash", True),
    ("scans the running page (axe-core, Playwright)", True),
    ("scans the running page (Axe-Core, Playwright)", True),
    ("install `@axe-core/playwright`", True),
    ("cite the WCAG rule or axe rule", True),
    ("the axe-accessibility plugin", True),
    ("the axe-mcp-server server", True),
    ("the Deque plugin", True),
    ("new AxeBuilder({ page })", True),
    ("await runAxeScan(page)", True),
    ("const result = axeScan(page)", True),
    ("test = withAxe(test)", True),
    ("import axecore", True),
    ("import axeCore", True),
    ("await AxeScan(page)", True),
    ("await RunAxeScan(page)", True),
    ("import AxeCore", True),
    ("   - Run `run_playwright_keyboard_scan`.", False),
    ("label both chart axes, relaxed", False),
    ("plot withAxes(chart)", False),
    ("from collections import deque", False),
]


class LinePatterns(unittest.TestCase):
    """Each pattern that flags lines in the docs catches what it should, and nothing else."""

    # (name, pattern, [(line, whether it is flagged)])
    PATTERNS = [
        ("merge ask on the board", vp.MERGE_ON_BOARD, MERGE_ON_BOARD_CASES),
        ("old board rule", vp.OLD_BOARD_RULE, OLD_BOARD_RULE_CASES),
        ("old rounds rule", vp.OLD_ROUNDS_RULE, OLD_ROUNDS_RULE_CASES),
        ("old board router", vp.OLD_BOARD_ROUTER, OLD_BOARD_ROUTER_CASES),
        ("retired accessibility names", vp.RETIRED_A11Y_NAMES, RETIRED_A11Y_CASES),
    ]

    def test_pattern_flags_the_right_lines(self):
        for name, pattern, cases in self.PATTERNS:
            for line, flagged in cases:
                with self.subTest(name, line=line):
                    self.assertEqual(bool(pattern.search(line)), flagged)


class RetiredA11yScan(unittest.TestCase):
    """check_retired_a11y_names reports each mention of a dropped accessibility tool (#62)."""

    # (line, the matched text the message shows)
    MENTIONS = [
        ("tool", f"tools: Read, {vp.A11Y_PREFIX}run_axe_scan", vp.A11Y_PREFIX + "run_axe_scan"),
        ("prose", "cite the WCAG rule or axe rule", "axe"),
    ]

    def test_the_message_shows_the_matched_text(self):
        for label, line, match in self.MENTIONS:
            with self.subTest(label):
                self.assertEqual(scan(vp.check_retired_a11y_names, "", {"agent.md": f"ok\n{line}"}),
                                 [f"agent.md:2: {vp.RETIRED_A11Y_MESSAGE.replace(vp.MATCHED_TEXT, match)}"])

    def test_every_agent_file_is_scanned(self):
        self.assertEqual({a.path for a in vp.load_agents()} - set(vp.repo_docs({".md"})), set())

    def test_a_plugin_json_file_is_scanned(self):
        with tempfile.TemporaryDirectory() as tmp:
            manifest = Path(tmp) / "plugins" / "x" / "plugin.json"
            manifest.parent.mkdir(parents=True)
            manifest.write_text('{\n  "description": "uses axe-core"\n}\n', encoding="utf-8")
            with mock.patch.multiple(vp, ROOT=Path(tmp), problems=[]):
                vp.check_retired_a11y_names()
                self.assertEqual([p.split(": ")[0] for p in vp.problems], ["plugins/x/plugin.json:2"])


class A11yTools(unittest.TestCase):
    def test_a_tool_outside_the_list_is_reported(self):
        dropped = vp.A11Y_PREFIX + "run_axe_scan"
        tools = [vp.A11Y_PREFIX + tool for tool in vp.A11Y_READ_ONLY_TOOLS] + [dropped]
        for path in vp.A11Y_SCANNING_AGENTS:
            with self.subTest(agent=path.stem), mock.patch.object(vp, "problems", []):
                vp.check_a11y_tools({path: tools})
                self.assertIn(f"{vp.rel(path)}: {dropped} is not one of the read-only accessibility-agents tools",
                              vp.problems)


class A11yScanRules(unittest.TestCase):
    """Both agents that scan pages carry every shared scan rule (#62)."""

    ALL_RULES = "\n".join(vp.A11Y_SCAN_RULES.values())

    def test_an_agent_missing_a_rule_is_reported(self):
        for agent in vp.A11Y_SCANNING_AGENTS:
            for rule, line in vp.A11Y_SCAN_RULES.items():
                texts = dict.fromkeys(vp.A11Y_SCANNING_AGENTS, self.ALL_RULES)
                texts[agent] = self.ALL_RULES.replace(line, "")
                with self.subTest(agent=agent.stem, rule=rule), \
                        mock.patch.multiple(vp, problems=[], read_or_fail=texts.get):
                    vp.check_a11y_scan_rules()
                    self.assertEqual(vp.problems, [
                        f"{vp.rel(agent)}: must carry the {rule} rule word for word. Copy this text into it:\n{line}\n"
                        "If the change is intended, update A11Y_SCAN_RULES in scripts/validate-plugins.py and every "
                        "file that carries the rule."])

    def test_the_scanning_agents_are_the_critic_and_implementer_ui(self):
        self.assertEqual([path.stem for path in vp.A11Y_SCANNING_AGENTS], ["accessibility-critic", "implementer-ui"])


class A11yScanReasons(unittest.TestCase):
    """The README explains exactly the fixed reasons, and route-work finds the missing-Playwright one (#62)."""

    ROWS = [f"| `{reason}` | Do this. |" for reason in vp.A11Y_SCAN_REASONS]
    README = "\n".join([f"### {vp.A11Y_REASONS_SECTION}", "", "| Reason | Next step |", "| --- | --- |", *ROWS,
                        "| Any other reason | Do this. |", "", "### Next section", "| `not a reason` | x |"])
    ROUTE = f"on `not scanned: {vp.A11Y_PLAYWRIGHT_MISSING}`, add a row"
    # (label, README text, route-work text, text each reported problem holds)
    CASES = [
        ("matching files pass", README, ROUTE, []),
        ("missing key", README.replace(ROWS[1] + "\n", ""), ROUTE, ["must list exactly"]),
        ("extra key", README.replace(ROWS[1], ROWS[1] + "\n| `a new reason` | x |"), ROUTE, ["must list exactly"]),
        ("missing heading", README.replace(f"### {vp.A11Y_REASONS_SECTION}", "### Other"), ROUTE, ["must have the"]),
        ("missing route-work phrase", README, "no phrase here", ["must contain"]),
    ]

    def test_each_mismatch_is_reported(self):
        for label, readme, route, needles in self.CASES:
            texts = {vp.AGENT_ROSTER_README: readme, vp.ROUTE_WORK: route}
            with self.subTest(label), mock.patch.multiple(vp, problems=[], read_or_fail=texts.get):
                vp.check_a11y_scan_reasons()
                self.assertEqual([any(needle in p for needle in needles) for p in vp.problems],
                                 [True] * len(needles), vp.problems)


class A11yChecksRun(unittest.TestCase):
    CHECKS = ["check_a11y_scan_rules", "check_a11y_scan_reasons", "check_retired_a11y_names"]

    def test_the_gate_runs_each_check(self):
        for name in self.CHECKS:
            with self.subTest(name), mock.patch.object(vp, "problems", []), mock.patch.object(vp, name) as check:
                vp.check_accessibility_agents(vp.load_agents())
                check.assert_called_once_with()


class ChatAskScan(unittest.TestCase):
    def test_the_old_rule_is_reported(self):
        self.assertIn(f"AGENTS.md:1: {vp.OLD_BOARD_RULE_MESSAGE}", scan_chat_asks(OLD_RULE_LINE))

    def test_only_the_home_states_the_rule_in_full(self):
        # Pinned on purpose (#83): the full rule lives in route-work rule 2, and
        # every other file points to it (ChatAskPointers in test_chat_ask_wording.py).
        self.assertEqual({path for path, terms in vp.CHAT_ASK_RULE_TERMS.items()
                          if set(vp.CHAT_ASK_TERMS) <= set(terms)}, {vp.ROUTE_WORK})


class BoardRouterScan(unittest.TestCase):
    """check_board_router_retired reports a rule doc that brings back the Board Router (#77)."""

    def test_a_router_line_is_reported(self):
        self.assertEqual(scan(vp.check_board_router_retired, "ok", {"doc.md": "x\nOnly the Board Router watches it."}),
                         [f"doc.md:2: {vp.OLD_BOARD_ROUTER_MESSAGE}"])


def rule_home(heading: str):
    """The rule in RULE_HOMES whose home has `heading`."""
    return next(rule for rule in vp.RULE_HOMES if rule.heading == heading)


BOARD_RULE = rule_home("## Check in")


class BoardCheckInRule(unittest.TestCase):
    """Every pointer to the board check-in rule says how to wake a closed chat (#77)."""

    def test_the_rule_lives_in_the_check_in_section(self):
        self.assertEqual((BOARD_RULE.heading, BOARD_RULE.section), ("## Check in", "Check in"))

    def test_every_file_that_states_the_rule_points_to_it(self):
        # Pinned on purpose: a pointer dropped by mistake would otherwise go unchecked.
        self.assertEqual(set(BOARD_RULE.pointers), {
            vp.COORDINATOR_PROMPT, vp.REPO_COORDINATOR_PROMPT, vp.ROUTE_WORK, vp.GUARDRAILS, vp.REPO_AGENTS_MD,
            vp.MULTI_AGENT, vp.REPO_MULTI_AGENT, vp.SETUP_SKILL_MD, vp.AGENT_ROSTER_README})

    def test_every_pointer_says_check_board(self):
        self.assertEqual(set(BOARD_RULE.pointers.values()), {vp.BOARD_WAKE_PHRASE})

    def test_a_pointer_without_the_wake_phrase_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            pointer = Path(tmp) / "pointer.md"
            pointer.write_text('Check the board when you start, as the `asks-board` skill\'s "Check in" section says.\n')
            rule = BOARD_RULE._replace(pointers={pointer: vp.BOARD_WAKE_PHRASE})
            with mock.patch.multiple(vp, problems=[], RULE_HOMES=[rule],
                                     rel=lambda path: path.name if path == pointer else path):
                vp.check_agent_roster_templates()
                self.assertEqual(vp.problems,
                                 [f"pointer.md: must say {vp.BOARD_WAKE_PHRASE!r} and point to `asks-board`"])


def pointer_problems(rule, path: Path, edit) -> list[str]:
    """check_rule_homes for `rule` and its pointer `path` alone, with `edit(text)` as the
    pointer's text and every other file as it is. Edits are in memory only."""
    real = {p: p.read_text(encoding="utf-8") for p in (rule.home, path)}
    with mock.patch.multiple(vp, problems=[], RULE_HOMES=[rule._replace(pointers={path: rule.pointers[path]})],
                             read_or_fail=lambda p: edit(real[p]) if p == path else real[p]):
        vp.check_rule_homes()
        return list(vp.problems)


def drop(term: str):
    """An edit that removes every `term`, in any case."""
    return lambda text: re.sub(re.escape(term), "", text, flags=re.I)


class PointerChecks:
    """The pointer checks every one-home rule gets (#83). A subclass sets RULE; each
    test runs once per pointer file."""

    RULE = None

    def link(self, path: Path) -> str:
        return self.RULE.own_links.get(path, self.RULE.link)

    def assertEachPointer(self, edit, message) -> None:
        for path in self.RULE.pointers:
            with self.subTest(file=str(vp.rel(path))):
                expected = [f"{vp.rel(path)}: {message(path)}"] if message else []
                self.assertEqual(pointer_problems(self.RULE, path, edit(path)), expected)

    def test_each_pointer_passes(self):
        self.assertEachPointer(lambda path: lambda text: text, None)

    def test_a_full_copy_coming_back_fails(self):
        step = self.RULE.never_copied[0]
        self.assertEachPointer(lambda path: lambda text: f"{text}\n{step}\n",
                               lambda path: f"copies the step {step!r}; point to {self.link(path)} instead")

    def test_a_missing_pointer_fails(self):
        self.assertEachPointer(lambda path: drop(self.RULE.pointers[path]),
                               lambda path: f"must say {self.RULE.pointers[path]!r} and point to {self.link(path)}")

    def test_a_missing_link_fails(self):
        self.assertEachPointer(lambda path: drop(self.link(path)),
                               lambda path: f"must say {self.RULE.pointers[path]!r} and point to {self.link(path)}")


class ReviewGatePointers(PointerChecks, unittest.TestCase):
    RULE = rule_home("## One round, then a fix check")

    def test_the_pointer_files_are_pinned(self):
        # Pinned on purpose: a pointer dropped by mistake would otherwise go unchecked.
        self.assertEqual(set(self.RULE.pointers), {
            vp.GUARDRAILS, vp.REPO_AGENTS_MD, vp.COORDINATOR_PROMPT, vp.REPO_COORDINATOR_PROMPT, vp.ROUTE_WORK,
            vp.SETUP_SKILL_MD, vp.AGENT_ROSTER_README, vp.PR_FINISHER})


ANCHOR = "#one-round-then-a-fix-check"
# (case, file that gives the link, the link, the problem, or None when the link works)
LINK_CASES = [
    ("a template's link to a file the setup writes", vp.MULTI_AGENT, f"](review-gate.md{ANCHOR})", None),
    ("the guardrails' link from the repo root", vp.GUARDRAILS, f"](docs/agents/review-gate.md{ANCHOR})", None),
    ("a repo file's link to a file only this repo has", vp.REPO_AGENTS_MD, "](docs/agents/ci.md)", None),
    ("a skill the plugin ships", vp.ROUTE_WORK, "`agent-roster:route-work` rule 2", None),
    ("a path the setup writes", vp.PR_FINISHER, "`docs/agents/review-gate.md`", None),
    ("a template's link to a file the setup does not write", vp.MULTI_AGENT, "](ci.md)",
     "links ](ci.md), but the setup does not write docs/agents/ci.md into a repo"),
    ("a template's link from the wrong folder", vp.GUARDRAILS, f"](review-gate.md{ANCHOR})",
     f"links ](review-gate.md{ANCHOR}), but review-gate.md does not exist"),
    ("a link to a heading that is not there", vp.MULTI_AGENT, "](review-gate.md#no-such-heading)",
     "links ](review-gate.md#no-such-heading), but docs/agents/review-gate.md has no heading with the anchor "
     "#no-such-heading"),
    ("a path that does not exist", vp.ROUTE_WORK, "`docs/agents/nope.md`",
     "links `docs/agents/nope.md`, but docs/agents/nope.md does not exist"),
    ("a plugin file's path the setup does not write", vp.PR_FINISHER, "`docs/agents/ci.md`",
     "links `docs/agents/ci.md`, but the setup does not write docs/agents/ci.md into a repo"),
    ("a skill no plugin ships", vp.ROUTE_WORK, "`agent-roster:no-such-skill`",
     "points to `agent-roster:no-such-skill`, a skill no plugin here ships"),
    ("text that is no link", vp.ROUTE_WORK, "route-work", "points to route-work, which is no skill name, path or markdown link"),
]


class PointerLinks(unittest.TestCase):
    """A pointer's link must reach its home in a repo the setup set up (#83)."""

    def test_each_link_is_judged(self):
        for case, path, link, problem in LINK_CASES:
            with self.subTest(case):
                self.assertEqual(vp.link_problem(path, link), problem)

    def test_a_wrong_link_in_a_pointer_fails(self):
        rule = ReviewGatePointers.RULE._replace(own_links={vp.MULTI_AGENT: "](ci.md)"},
                                                pointers={vp.MULTI_AGENT: "one round of review"}, section=None)
        problems = pointer_problems(rule, vp.MULTI_AGENT, lambda text: f"{text}\nOne round of review, see [x](ci.md).\n")
        self.assertEqual(problems, [f"{vp.rel(vp.MULTI_AGENT)}: links ](ci.md), but the setup does not write "
                                    "docs/agents/ci.md into a repo"])


OLD_TICKET_WRITER_YES = ("Creating or editing a ticket needs the owner's yes first. File or edit only what the brief "
                         "says the owner said yes to. If it does not say so, report the drafts and file nothing.")


class TicketWriterYes(unittest.TestCase):
    """ticket-writer states the ticket yes rule in the rule sources' words (#41)."""

    def test_ticket_writer_is_held_to_the_ticket_yes_rule(self):
        self.assertEqual({p for p, t in vp.CHAT_ASK_RULE_TERMS.items() if set(vp.TICKET_YES_TERMS) <= set(t)},
                         {vp.ISSUE_TRACKER, vp.REPO_ISSUE_TRACKER, vp.TICKET_WRITER})

    def test_the_old_paragraph_misses_each_term(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "ticket-writer.md"
            path.write_text(OLD_TICKET_WRITER_YES)
            with mock.patch.multiple(vp, ROOT=Path(tmp), problems=[]):
                vp.check_chat_asks({path: vp.TICKET_WRITER_YES_TERMS})
                self.assertEqual(len(vp.problems), len(vp.TICKET_WRITER_YES_TERMS))


class RepoDocs(unittest.TestCase):
    def test_a_symlink_and_its_target_count_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            docs = Path(tmp) / "docs"
            docs.mkdir()
            (docs / "a.md").write_text("x\n", encoding="utf-8")
            (docs / "b.md").symlink_to("a.md")
            with mock.patch.object(vp, "ROOT", Path(tmp)):
                self.assertEqual(vp.repo_docs({".md"}), [docs / "a.md"])


class SelfChecks(unittest.TestCase):
    def run_without_node(self, env: dict) -> list[str]:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            check = root / "plugins" / "p" / "skills" / "s" / "scripts" / "check-x.mjs"
            check.parent.mkdir(parents=True)
            check.write_text("")
            with mock.patch.multiple(vp, ROOT=root, problems=[]), \
                    mock.patch.object(vp.shutil, "which", return_value=None), \
                    mock.patch.dict(os.environ, env, clear=True), \
                    mock.patch("sys.stderr"):
                vp.run_self_checks()
                return list(vp.problems)

    def test_missing_node_fails_in_ci(self):
        out = self.run_without_node({"CI": "true"})
        self.assertTrue(any("node not found" in p for p in out), out)

    def test_missing_node_skips_locally(self):
        self.assertEqual(self.run_without_node({}), [])


if __name__ == "__main__":
    unittest.main()
