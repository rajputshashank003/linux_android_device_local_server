"""Manifest-backed React asset serving for the staged frontend rollout."""
from __future__ import annotations

import json
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit

DIST_DIR = Path(__file__).resolve().parent / "client" / "dist"


ALL_PAGES = ("landing", "admin", "host", "dev")
UI_COOKIE = "myforever_ui"
UI_MODES = ("react", "legacy")


def default_mode(environ=None):
    """Server-wide default interface: React unless MYFOREVER_FRONTEND=legacy."""
    environ = os.environ if environ is None else environ
    return "legacy" if environ.get("MYFOREVER_FRONTEND", "").strip().lower() == "legacy" else "react"


def preference_from_cookie(cookie_header):
    """Return the per-browser interface choice ("react"/"legacy") or None."""
    if not cookie_header:
        return None
    from http.cookies import CookieError, SimpleCookie
    jar = SimpleCookie()
    try:
        jar.load(cookie_header)
    except CookieError:
        return None
    morsel = jar.get(UI_COOKIE)
    return morsel.value if morsel is not None and morsel.value in UI_MODES else None


def enabled_pages(environ=None, preference=None):
    """Pages served by React for this request.

    Order of precedence: the browser's switch cookie, then the explicit staged
    allowlist MYFOREVER_REACT_PAGES (when the variable is set, even empty),
    then MYFOREVER_FRONTEND (default "react": every page).
    """
    environ = os.environ if environ is None else environ
    if preference == "legacy":
        return set()
    if preference == "react":
        return set(ALL_PAGES)
    if "MYFOREVER_REACT_PAGES" in environ:
        return {value.strip() for value in environ["MYFOREVER_REACT_PAGES"].split(",") if value.strip()}
    return set() if default_mode(environ) == "legacy" else set(ALL_PAGES)


def enabled(page, environ=None, preference=None):
    return page in enabled_pages(environ, preference)


def safe_switch_target(value):
    """Only same-site page paths are valid redirect targets for the UI switch."""
    import re
    if isinstance(value, str) and re.fullmatch(r"/(home|admin(/login)?|agentic|host(/new|/existing)?|deployed/[A-Za-z0-9_-]{1,64}|dev)?", value):
        return value
    return "/admin"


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


BUILD_HINT = ("Run `bash scripts/build_client.sh` to build it (Node.js required; "
              "on Termux: `pkg install nodejs`).")


def missing_build_notice(environ=None, dist_dir=None):
    """One startup message when React is selected but client/dist is not built.

    Requests already fall back to the classic pages in that case; this only
    tells the operator why and how to fix it. Returns None when nothing is wrong.
    """
    pages = enabled_pages(environ)
    entries = set()
    if "landing" in pages:
        entries.add("landing")
    if pages & {"admin", "host", "dev"}:
        entries.add("admin")
    if all(page_path(entry, dist_dir) is not None for entry in entries):
        return None
    return ("The React interface is selected but its build (client/dist) is missing or incomplete, "
            "so the classic interface is being served. " + BUILD_HINT)


def asset_content_type(path):
    return CONTENT_TYPES.get(Path(path).suffix.lower(), "application/octet-stream")
