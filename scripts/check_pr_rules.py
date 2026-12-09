#!/usr/bin/env python3
"""Pull-request rules that keep the repository's agent knowledge (skills/) current.

1. Branch names: <type>-<short-name> with a dash, for example feat-smart-clipboard or fix-terminal-reconnect.
   A slash (feat/name) is rejected.
2. Code changes ship with knowledge updates: a change to application code must also change skills/,
   summary.md, docs/ or another knowledge file, so the next agent can read the skills instead of
   re-exploring the source.
3. New modules are indexed: a new top-level Python/shell/HTML file, script, Termux hook or React
   screen/component folder must be mentioned somewhere under skills/.

Usage:
  python3 scripts/check_pr_rules.py --base origin/main [--branch NAME] [--no-docs-needed]

--no-docs-needed skips rules 2 and 3 for changes that really need no knowledge update (CI sets it
from the PR label `no-docs-needed`). Rule 1 always applies. Exit status 1 lists every violation.
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
BRANCH_TYPES = ("feat", "fix", "chore", "docs", "refactor", "test", "perf", "ci", "build", "revert")
BRANCH_RE = re.compile(r"^(?:%s)-[a-z0-9][a-z0-9._-]{0,79}$" % "|".join(BRANCH_TYPES))
# Branches made by bots or by the release process, not by contributors.
EXEMPT_BRANCH_RE = re.compile(r"^(?:main|dependabot/.+|renovate/.+)$")
KNOWLEDGE_FILES = {"summary.md", "README.md", "AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", "SECURITY.md", "context.md"}
KNOWLEDGE_DIRS = ("skills/", "docs/")
CODE_SUFFIXES = {".py", ".sh", ".html", ".ts", ".tsx", ".js", ".jsx", ".css"}
# Never "code" for this rule: tests, vendored or generated assets, and the build output.
NOT_CODE_RE = re.compile(r"(^tests/|^assets/(pdfjs|xterm)/|^client/dist/|\.test\.[jt]sx?$|^client/e2e/|^client/src/test/)")


def git(*args: str, cwd: Path = ROOT) -> str:
    return subprocess.run(("git", *args), cwd=cwd, check=True, capture_output=True, text=True).stdout


def changed_files(base: str, cwd: Path = ROOT, diff_filter: str = "ACMRD") -> list[str]:
    merge_base = git("merge-base", base, "HEAD", cwd=cwd).strip()
    out = git("diff", "--name-only", f"--diff-filter={diff_filter}", merge_base, "HEAD", cwd=cwd)
    return sorted(line for line in out.splitlines() if line)


def is_knowledge(path: str) -> bool:
    return path in KNOWLEDGE_FILES or path.startswith(KNOWLEDGE_DIRS)


def is_code(path: str) -> bool:
    return PurePosixPath(path).suffix in CODE_SUFFIXES and not NOT_CODE_RE.search(path) and not is_knowledge(path)


def needs_index_entry(path: str) -> str | None:
    """The name a new file must be documented under, or None when no skills entry is required."""
    parts = PurePosixPath(path).parts
    if len(parts) == 1 and is_code(path):
        return path  # top-level server.py, service scripts, legacy pages
    if parts[0] in ("scripts", "termux") and is_code(path):
        return path
    if len(parts) >= 4 and parts[:2] == ("client", "src") and parts[2] in ("screens", "components") and is_code(path):
        return parts[3]  # a new screen/component folder; files inside it are covered by its entry
    return None


def skills_text(cwd: Path = ROOT) -> str:
    return "\n".join(p.read_text(encoding="utf-8", errors="replace") for p in sorted((cwd / "skills").rglob("*.md")))


def check_branch(branch: str) -> list[str]:
    if not branch or EXEMPT_BRANCH_RE.match(branch) or BRANCH_RE.match(branch):
        return []
    return [f"Branch '{branch}' does not follow <type>-<short-name> (types: {', '.join(BRANCH_TYPES)}; "
            "lowercase letters, digits, '.', '_' or '-'), e.g. feat-smart-clipboard (a dash, not a slash). Rename it: "
            "git branch -m <new-name>. See skills/COMMITS_AND_FORMATTING.md."]


def check_knowledge(base: str, cwd: Path = ROOT) -> list[str]:
    errors = []
    changed = changed_files(base, cwd)
    code = [path for path in changed if is_code(path)]
    if code and not any(is_knowledge(path) for path in changed):
        shown = ", ".join(code[:8]) + (f" and {len(code) - 8} more" if len(code) > 8 else "")
        errors.append("Application code changed without a skills/docs update: " + shown + ". Update the affected "
                      "skills (see the update map in skills/CHANGE_MANAGEMENT.md) and summary.md when project "
                      "knowledge changes. If nothing an agent relies on changed, add the PR label no-docs-needed.")
    added = changed_files(base, cwd, "A")
    names = sorted({name for name in (needs_index_entry(path) for path in added) if name})
    if names:
        text = skills_text(cwd)
        missing = [name for name in names if name not in text]
        if missing:
            errors.append("New files or folders are not mentioned anywhere under skills/: " + ", ".join(missing) +
                          ". Add them to skills/FILE_INDEX.md (and a module doc in skills/modules/ for a new "
                          "subsystem) so agents can find them without scanning the source.")
    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--base", default="origin/main", help="ref the branch is compared with (default origin/main)")
    parser.add_argument("--branch", help="branch name to check (default: the current branch)")
    parser.add_argument("--no-docs-needed", action="store_true", help="skip the knowledge rules (PR label no-docs-needed)")
    args = parser.parse_args(argv)
    branch = args.branch if args.branch is not None else git("rev-parse", "--abbrev-ref", "HEAD").strip()
    errors = check_branch(branch)
    if not args.no_docs_needed:
        try:
            errors += check_knowledge(args.base)
        except subprocess.CalledProcessError as exc:
            errors.append(f"Could not compare with {args.base}: {exc.stderr.strip() or exc}. Fetch it first (git fetch origin).")
    for error in errors:
        print(f"[FAIL] {error}", file=sys.stderr)
    if not errors:
        print("[OK] Branch name and knowledge updates follow the repository rules.")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
