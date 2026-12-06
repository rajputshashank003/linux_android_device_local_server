#!/usr/bin/env python3
"""Flag common weak/skipped assertions in frontend tests without rewriting them."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEST_ROOTS = (ROOT / "client" / "src", ROOT / "client" / "parity")
RULES = (
    (re.compile(r"\.toBeTruthy\s*\("), "prefer a specific assertion over toBeTruthy"),
    (re.compile(r"expect\.anything\s*\("), "do not use expect.anything for contract payloads"),
    (re.compile(r"\b(?:test|it)\.skip\s*\("), "skipped frontend tests need a linked migration ledger row"),
)


def findings(roots=TEST_ROOTS):
    issues = []
    for root in roots:
        if not root.exists():
            continue
        for path in sorted(root.rglob("*.test.*")) + sorted(root.rglob("*.spec.*")):
            if path.suffix not in (".ts", ".tsx", ".js", ".jsx"):
                continue
            text = path.read_text(encoding="utf-8")
            for pattern, message in RULES:
                for match in pattern.finditer(text):
                    line = text.count("\n", 0, match.start()) + 1
                    issues.append(f"{path.relative_to(ROOT)}:{line}: {message}")
    return issues


def main() -> int:
    issues = findings()
    if issues:
        print("Frontend test-strength audit: FAIL")
        print("\n".join(f"- {issue}" for issue in issues))
        return 1
    print("Frontend test-strength audit: PASS (no weak or untracked skipped assertions found)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
