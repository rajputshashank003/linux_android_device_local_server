"""Manifest-backed React asset serving for the staged frontend rollout."""
from __future__ import annotations

import json
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit

DIST_DIR = Path(__file__).resolve().parent / "client" / "dist"


def enabled_pages(environ=None):
    environ = os.environ if environ is None else environ
    return {value.strip() for value in environ.get("MYFOREVER_REACT_PAGES", "").split(",") if value.strip()}


def enabled(page, environ=None):
    return page in enabled_pages(environ)


# Built assets are served only with these extensions and fixed content types, so a
# future build artefact (for example .html or .svg) can never become active content.
CONTENT_TYPES = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
}

_CACHE = {}


def _manifest(dist_dir=None):
    path = Path(dist_dir or DIST_DIR) / ".vite" / "manifest.json"
    try:
        stat = path.stat()
    except OSError:
        return None
    key = (str(path), stat.st_mtime_ns, stat.st_size)
    cached = _CACHE.get(str(path))
    if cached and cached[0] == key:
        return cached[1]
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    value = value if isinstance(value, dict) else None
    _CACHE[str(path)] = (key, value)
    return value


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
    if raw not in all_files or Path(raw).suffix.lower() not in CONTENT_TYPES:
        return None
    root = (Path(dist_dir or DIST_DIR) / "static").resolve()
    candidate = (root / raw).resolve()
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
    return CONTENT_TYPES.get(Path(path).suffix.lower(), "application/octet-stream")
