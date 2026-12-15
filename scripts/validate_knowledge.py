#!/usr/bin/env python3
"""Validate required knowledge docs and repository-local Markdown links."""
from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = (
    "skills/README.md",
    "skills/PROJECT_OVERVIEW.md",
    "skills/ARCHITECTURE.md",
    "skills/FILE_INDEX.md",
    "skills/FUNCTIONS_INDEX.md",
    "skills/DATABASE.md",
    "skills/API_DOCUMENTATION.md",
    "skills/FRONTEND.md",
    "skills/BACKEND.md",
    "skills/DEPENDENCIES.md",
    "skills/CONFIGURATION.md",
    "skills/BUSINESS_LOGIC.md",
    "skills/WORKFLOWS.md",
    "skills/CODING_CONVENTIONS.md",
    "skills/TESTING.md",
    "skills/SECURITY.md",
    "skills/DEVELOPMENT_GUIDE.md",
    "skills/CHANGE_MANAGEMENT.md",
    "skills/COMMITS_AND_FORMATTING.md",
    "skills/migration/README.md",
    "skills/modules/FRONTEND_REACT.md",
    "skills/UI_UX.md",
    "skills/agents/UNIVERSAL_AGENT_INSTRUCTIONS.md",
    "summary.md",
)
LINK = re.compile(r"!?(?:\[[^\]]*\])\(([^)]+)\)")


def markdown_files(root: Path = ROOT):
    yield from root.glob("*.md")
    yield from (root / "skills").rglob("*.md")
    yield from (root / "docs").rglob("*.md")
    yield from (root / "modules").rglob("*.md")


def validate(root: Path = ROOT) -> list[str]:
    root = Path(root).resolve()
    errors = []
    for name in REQUIRED:
        path = root / name
        if not path.is_file():
            errors.append(f"missing required document: {name}")
        elif len(path.read_text(encoding="utf-8").strip()) < 80:
            errors.append(f"document is unexpectedly short: {name}")

    for source in markdown_files(root):
        try:
            text = source.read_text(encoding="utf-8")
        except (OSError, UnicodeError) as exc:
            errors.append(f"cannot read {source.relative_to(root)}: {type(exc).__name__}")
            continue
        for target in LINK.findall(text):
            target = target.strip().split(maxsplit=1)[0].strip("<>")
            if not target or target.startswith(("http://", "https://", "mailto:", "#", "data:")):
                continue
            target = unquote(target.split("#", 1)[0].split("?", 1)[0])
            if not target:
                continue
            resolved = (source.parent / target).resolve()
            try:
                resolved.relative_to(root)
            except ValueError:
                errors.append(f"link escapes repository: {source.relative_to(root)} -> {target}")
                continue
            if not resolved.exists():
                errors.append(f"broken local link: {source.relative_to(root)} -> {target}")
    return errors


def main() -> int:
    errors = validate()
    if errors:
        print("Knowledge validation: FAIL")
        for error in errors:
            print(f"- {error}")
        return 1
    print(f"Knowledge validation: PASS ({len(REQUIRED)} required documents; local Markdown links resolve)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
