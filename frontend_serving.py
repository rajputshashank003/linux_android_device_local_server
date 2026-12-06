"""Manifest-backed React asset serving for the staged frontend rollout."""
from __future__ import annotations

import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit

DIST_DIR = Path(__file__).resolve().parent / "client" / "dist"


def enabled_pages(environ=None):
    environ = os.environ if environ is None else environ
    return {value.strip() for value in environ.get("MYFOREVER_REACT_PAGES", "").split(",") if value.strip()}


def enabled(page, environ=None):
    return page in enabled_pages(environ)


def _manifest(dist_dir=None):
    root = Path(dist_dir or DIST_DIR)
    try:
        value = json.loads((root / ".vite" / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def _closure(entry_key, manifest):
    found = set()
    pending = [entry_key]
    while pending:
        key = pending.pop()
        if key in found:
            continue
        entry = manifest.get(key)
        if not isinstance(entry, dict):
            continue
        found.add(key)
        pending.extend(child for child in entry.get("imports", []) if isinstance(child, str))
        pending.extend(child for child in entry.get("dynamicImports", []) if isinstance(child, str))
    files = set()
    for key in found:
        entry = manifest.get(key, {})
        referenced = []
        if isinstance(entry.get("file"), str):
            referenced.append(entry["file"])
        referenced.extend(item for item in entry.get("css", []) if isinstance(item, str))
        referenced.extend(item for item in entry.get("assets", []) if isinstance(item, str))
        for item in referenced:
            normalized = item.removeprefix("static/")
            files.add(normalized)
    return files


def static_files(dist_dir=None):
    manifest = _manifest(dist_dir)
    if manifest is None:
        return set(), set()
    all_files = _closure("index.html", manifest) | _closure("admin.html", manifest)
    public_files = _closure("index.html", manifest)
    return all_files, public_files


def page_path(page, dist_dir=None):
    if page not in {"landing", "admin"}:
        return None
    manifest = _manifest(dist_dir)
    entry_key = "index.html" if page == "landing" else "admin.html"
    if manifest is None or not isinstance(manifest.get(entry_key), dict):
        return None
    target = Path(dist_dir or DIST_DIR) / entry_key
    return target if target.is_file() else None


def asset_path(request_path, dist_dir=None):
    if not request_path.startswith("/static/"):
        return None
    raw = unquote(urlsplit(request_path).path[len("/static/"):])
    if not raw or raw.startswith("/") or "\\" in raw or any(part in {".", ".."} for part in raw.split("/")):
        return None
    all_files, _ = static_files(dist_dir)
    if raw not in all_files:
        return None
    root = Path(dist_dir or DIST_DIR).resolve()
    candidate = (root / "static" / raw).resolve()
    if not candidate.is_relative_to(root) or not candidate.is_file():
        return None
    return candidate


def is_public_asset(request_path, dist_dir=None):
    if not request_path.startswith("/static/"):
        return False
    raw = unquote(urlsplit(request_path).path[len("/static/"):])
    _, public_files = static_files(dist_dir)
    return raw in public_files


def asset_content_type(path):
    kind, _ = mimetypes.guess_type(str(path))
    return kind or "application/octet-stream"
