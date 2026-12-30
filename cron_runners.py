"""Runs one Cron Jobs attempt: an HTTP request, a health check or a JavaScript function, plus failure alerts.

Network policy (HTTP, health checks, alerts and `fetch` in scripts): http and https only. Loopback and the home
network are allowed, because checking this device's own routes and LAN services is a main use. Cloud metadata,
link-local, multicast and unspecified addresses are refused. For HTTP the check runs on the address the socket
actually connected to, so a DNS answer that changes between the check and the connection cannot get around it; every
redirect is checked again.

JavaScript runs in a separate Node.js process (cron_sandbox.js) started with Node's permission model: no file
system, child processes, workers, addons or WASI; network only. It gets a memory cap, a wall-clock timeout, a CPU
limit and a lower priority, a clean environment and an empty private working folder. Node documents its permission
model as a seat belt against mistakes, not a wall against hostile code; only the admin, who already has a shell on
this device, can create jobs.
"""
import http.client
import ipaddress
import json
import os
import re
import shutil
import signal
import socket
import ssl
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parent
SANDBOX_FILE = ROOT / "cron_sandbox.js"
USER_AGENT = "YouNode-Cron/1.0"
MAX_URL = 2048
MAX_REDIRECTS = 5
MAX_READ_BYTES = 1024 * 1024        # body read for status/keyword checks
HTTP_EXCERPT_BYTES = 4096           # body kept in the run history for HTTP jobs
HEALTH_EXCERPT_BYTES = 1024         # body kept for a failed health check (none when it passes)
MAX_SCRIPT_STDOUT = 512 * 1024      # raw protocol bytes read from the sandbox
MAX_SCRIPT_OUTPUT = 16 * 1024       # console text kept in the run history
MAX_RESULT_BYTES = 16 * 1024        # returned value kept (also handed to the next run as ctx.previous)
MAX_STDERR = 8 * 1024
BLOCKED_NETWORKS = tuple(ipaddress.ip_network(net) for net in (
    "0.0.0.0/8", "169.254.0.0/16", "100.100.100.200/32", "224.0.0.0/4", "240.0.0.0/4", "255.255.255.255/32",
    "::/128", "fe80::/10", "ff00::/8", "fd00:ec2::254/128",
))
# Inherited by the sandbox only when set: what Node and the Android C library need, never server secrets.
SANDBOX_ENV_KEYS = ("PATH", "PREFIX", "LANG", "LC_ALL", "ANDROID_ROOT", "ANDROID_DATA", "ANDROID_ART_ROOT",
                    "ANDROID_I18N_ROOT", "ANDROID_TZDATA_ROOT", "LD_LIBRARY_PATH", "SSL_CERT_FILE", "SSL_CERT_DIR",
                    "NODE_EXTRA_CA_CERTS")


SENSITIVE_HEADERS = ("authorization", "cookie", "proxy-authorization")


class BlockedAddress(OSError):
    """The target resolved to an address the policy refuses."""


def is_blocked_address(address):
    try:
        ip = ipaddress.ip_address(address.split("%", 1)[0])
    except ValueError:
        return True
    if ip.version == 6 and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return any(ip in network for network in BLOCKED_NETWORKS)


def check_url(url):
    """Raises ValueError with a message for the user when the URL cannot be requested."""
    if not isinstance(url, str) or not url.strip():
        raise ValueError("Enter a URL.")
    if len(url) > MAX_URL:
        raise ValueError(f"The URL is longer than {MAX_URL} characters.")
    if any(ord(char) < 33 or char == "\x7f" for char in url):
        raise ValueError("The URL cannot contain spaces or control characters.")
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        raise ValueError("The URL is not valid.") from None
    if parts.scheme not in ("http", "https"):
        raise ValueError("The URL must start with http:// or https://.")
    if not parts.hostname:
        raise ValueError("The URL needs a host name.")
    if parts.username or parts.password:
        raise ValueError("Put credentials in an Authorization header, not in the URL.")
    if port == 0:
        raise ValueError("The URL's port is not valid.")
    try:
        ipaddress.ip_address(parts.hostname.split("%", 1)[0])
        literal = True
    except ValueError:
        literal = False
    if literal and is_blocked_address(parts.hostname):
        raise ValueError("That address is blocked: cloud metadata and link-local addresses cannot be requested.")
    return parts


def _guarded_connection(address, timeout=None, source_address=None, *args, **kwargs):
    sock = socket.create_connection(address, timeout, source_address)
    try:
        peer = sock.getpeername()[0]
    except OSError:
        sock.close()
        raise
    if is_blocked_address(peer):
        sock.close()
        raise BlockedAddress(f"{address[0]} resolves to a blocked address (cloud metadata or link-local).")
    return sock


# CA bundles to try when Python's own default store is empty (python.org builds on macOS, some minimal images).
CA_BUNDLES = ("/etc/ssl/cert.pem", "/etc/ssl/certs/ca-certificates.crt", "/etc/pki/tls/certs/ca-bundle.crt",
              "/data/data/com.termux/files/usr/etc/tls/cert.pem")


def _tls_context(insecure):
    context = ssl.create_default_context()
    if insecure:
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
        return context
    if not context.cert_store_stats().get("x509_ca"):
        prefix = os.environ.get("PREFIX")
        for bundle in ((f"{prefix}/etc/tls/cert.pem",) if prefix else ()) + CA_BUNDLES:
            if os.path.isfile(bundle):
                try:
                    context.load_verify_locations(cafile=bundle)
                    break
                except (OSError, ssl.SSLError):
                    continue
    return context


def _status_ranges(spec):
    """'2xx' | '200' | '200-299' | '200,204,3xx' -> [(low, high), ...]; ValueError when invalid."""
    text = (spec or "2xx").replace(" ", "").lower()
    ranges = []
    for part in text.split(","):
        if re.fullmatch(r"[1-5]xx", part):
            low = int(part[0]) * 100
            ranges.append((low, low + 99))
        elif re.fullmatch(r"[1-5]\d\d-[1-5]\d\d", part):
            low, high = (int(value) for value in part.split("-"))
            if low > high:
                raise ValueError(f"The status range {part} runs backwards.")
            ranges.append((low, high))
        elif re.fullmatch(r"[1-5]\d\d", part):
            ranges.append((int(part), int(part)))
        else:
            raise ValueError("Expected status looks like 2xx, 200, 200-299 or 200,204,3xx.")
    if len(ranges) > 20:
        raise ValueError("Use at most 20 expected status entries.")
    return ranges


def check_status_spec(spec):
    _status_ranges(spec)
    return (spec or "2xx").replace(" ", "").lower()


def _ms(started):
    return int((time.monotonic() - started) * 1000)


def _decode(data):
    return data.decode("utf-8", errors="replace")


def _readable(content_type):
    kind = (content_type or "").split(";")[0].strip().lower()
    return (not kind or kind.startswith("text/") or kind.endswith(("json", "xml", "javascript")) or "+json" in kind
            or "+xml" in kind or kind in ("application/x-www-form-urlencoded",))


def _format_size(count):
    return f"{count} B" if count < 1024 else f"{count / 1024:.1f} KB" if count < 1048576 else f"{count / 1048576:.1f} MB"


def request(url, method="GET", headers=(), body=None, timeout=30, follow_redirects=True, insecure_tls=False,
            max_read=MAX_READ_BYTES):
    """One guarded HTTP exchange (with redirects). Returns a dict with status, reason, headers, body (bytes, at most
    max_read), size, final url, redirects and durationMs; raises OSError/ValueError/http.client errors."""
    started = time.monotonic()
    deadline = started + timeout
    method = method.upper()
    payload = body.encode("utf-8") if isinstance(body, str) else body
    headers = list(headers)
    redirects = 0
    while True:
        parts = check_url(url)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("timed out")
        port = parts.port
        if parts.scheme == "https":
            context = _tls_context(insecure_tls)
            conn = http.client.HTTPSConnection(parts.hostname, port, timeout=remaining, context=context)
        else:
            conn = http.client.HTTPConnection(parts.hostname, port, timeout=remaining)
        conn._create_connection = _guarded_connection
        path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
        sent = {"User-Agent": USER_AGENT, "Accept": "*/*"}
        sent.update({name: value for name, value in headers})
        try:
            conn.request(method, path, body=payload if payload else None, headers=sent)
            response = conn.getresponse()
            location = response.getheader("Location")
            if follow_redirects and response.status in (301, 302, 303, 307, 308) and location:
                response.read(65536)
                redirects += 1
                if redirects > MAX_REDIRECTS:
                    raise ValueError(f"Stopped after {MAX_REDIRECTS} redirects.")
                target = urljoin(url, location)
                if urlsplit(target).hostname != parts.hostname:
                    # Like browsers: credentials never follow a redirect to another host.
                    headers = [(name, value) for name, value in headers if name.lower() not in SENSITIVE_HEADERS]
                url = target
                if response.status == 303 or (response.status in (301, 302) and method not in ("GET", "HEAD")):
                    method, payload = "GET", None
                continue
            chunks, size, kept = [], 0, 0
            while True:
                if time.monotonic() > deadline:
                    raise TimeoutError("timed out while reading the response")
                chunk = response.read(65536) if method != "HEAD" else b""
                if not chunk:
                    break
                size += len(chunk)
                if kept < max_read:
                    piece = chunk[:max_read - kept]
                    chunks.append(piece)
                    kept += len(piece)
                if size > 64 * max_read:
                    break  # stop reading a huge download; the size shown is then "at least"
            return {"status": response.status, "reason": response.reason or "", "url": url, "redirects": redirects,
                    "headers": {key.lower(): value for key, value in response.getheaders()},
                    "body": b"".join(chunks), "size": size, "durationMs": _ms(started)}
        finally:
            conn.close()


def _failure_text(exc):
    if isinstance(exc, BlockedAddress):
        return str(exc)
    if isinstance(exc, (TimeoutError, socket.timeout)):
        return "Timed out."
    if isinstance(exc, ssl.SSLCertVerificationError):
        return "The TLS certificate is not trusted (turn on “Ignore TLS errors” for a self-signed device)."
    if isinstance(exc, ssl.SSLError):
        return f"TLS failed: {exc.reason or type(exc).__name__}."
    if isinstance(exc, socket.gaierror):
        return "The host name could not be found."
    if isinstance(exc, ConnectionRefusedError):
        return "Connection refused: nothing is listening on that port."
    if isinstance(exc, ValueError):
        return str(exc)
    if isinstance(exc, OSError):
        return f"Network error: {exc.strerror or type(exc).__name__}."
    return f"Request failed: {type(exc).__name__}."


def _keyword_failure(text, keyword, mode, case_sensitive):
    if not keyword:
        return ""
    haystack, needle = (text, keyword) if case_sensitive else (text.lower(), keyword.lower())
    found = needle in haystack
    if mode == "absent" and found:
        return f"The response contains “{keyword}”."
    if mode != "absent" and not found:
        return f"The response does not contain “{keyword}”."
    return ""


def run_http(config, health=False):
    """An HTTP request or health check attempt -> result dict (status, httpStatus, durationMs, summary, output, error)."""
    started = time.monotonic()
    method = config.get("method") or "GET"
    try:
        response = request(config["url"], method, [(item["name"], item["value"]) for item in config.get("headers", [])],
                           config.get("body") or None, config.get("timeout", 30), config.get("followRedirects", True),
                           config.get("insecureTls", False))
    except Exception as exc:  # every failure becomes a failed run with a readable reason
        timed_out = isinstance(exc, (TimeoutError, socket.timeout))
        return {"status": "timeout" if timed_out else "failed", "httpStatus": None, "durationMs": _ms(started),
                "summary": _failure_text(exc), "output": "", "error": _failure_text(exc)}
    code = response["status"]
    text = _decode(response["body"]) if _readable(response["headers"].get("content-type")) else ""
    problems = []
    if not any(low <= code <= high for low, high in _status_ranges(config.get("expectStatus"))):
        problems.append(f"Status {code} is not the expected {config.get('expectStatus') or '2xx'}.")
    keyword_problem = _keyword_failure(text, config.get("keyword", ""), config.get("keywordMode", "contains"),
                                       config.get("caseSensitive", False))
    if keyword_problem:
        problems.append(keyword_problem)
    max_ms = config.get("maxMs") or 0
    if health and max_ms and response["durationMs"] > max_ms:
        problems.append(f"Slow: {response['durationMs']} ms is over the {max_ms} ms limit.")
    size = _format_size(response["size"])
    summary = f"HTTP {code} {response['reason']}".strip() + f" · {response['durationMs']} ms · {size}"
    if response["redirects"]:
        summary += f" · {response['redirects']} redirect{'s' if response['redirects'] > 1 else ''}"
    excerpt_limit = HEALTH_EXCERPT_BYTES if health else HTTP_EXCERPT_BYTES
    keep_body = not health or problems
    if keep_body and text:
        output = text[:excerpt_limit] + ("\n… (truncated)" if len(text) > excerpt_limit or response["size"] > len(response["body"]) else "")
    elif keep_body and response["body"]:
        output = f"[{size} of {response['headers'].get('content-type') or 'binary data'} not shown]"
    else:
        output = ""
    return {"status": "failed" if problems else "success", "httpStatus": code, "durationMs": response["durationMs"],
            "summary": problems[0] if problems else summary, "output": output, "error": " ".join(problems)}


# ---- JavaScript sandbox ---------------------------------------------------------------------------------------------

_NODE = {"checked": 0.0, "info": None}
_NODE_LOCK = threading.Lock()
NODE_RECHECK_SECONDS = 300


def _probe(argv):
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=15, check=False,
                              stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        return None


def node_info(refresh=False):
    """Whether JavaScript jobs can run: Node.js path/version and the permission flags it supports (cached 5 min)."""
    with _NODE_LOCK:
        if not refresh and _NODE["info"] and time.monotonic() - _NODE["checked"] < NODE_RECHECK_SECONDS:
            return dict(_NODE["info"])
    node = shutil.which("node")
    info = {"available": False, "version": None, "sandbox": None, "networkFlag": False, "message": ""}
    if not node:
        info["message"] = "Node.js is not installed. In Termux run: pkg install nodejs-lts"
    else:
        version = _probe([node, "--version"])
        info["version"] = version.stdout.strip() if version and version.returncode == 0 else None
        flag = None
        for candidate in ("--permission", "--experimental-permission"):
            result = _probe([node, candidate, "--no-warnings", "-e", "0"])
            if result and result.returncode == 0:
                flag = candidate
                break
        if not flag:
            info["message"] = "This Node.js has no permission model. Node.js 20 or newer is needed to run scripts safely."
        else:
            # Node 25+ blocks the network under the permission model unless --allow-net is given; older versions
            # do not know the flag and never block the network.
            network = _probe([node, flag, "--allow-net", "--no-warnings", "-e", "0"])
            info.update(available=True, sandbox=flag, networkFlag=bool(network and network.returncode == 0),
                        message="Scripts run in Node.js with no file system or process access.")
    info["path"] = node
    with _NODE_LOCK:
        _NODE.update(checked=time.monotonic(), info=info)
    return dict(info)


_ACTIVE = {}          # pid -> Popen, so a stopping server can end running scripts
_ACTIVE_LOCK = threading.Lock()


def stop_scripts():
    """Kill every running script (server shutdown). Returns how many were stopped."""
    with _ACTIVE_LOCK:
        processes = list(_ACTIVE.values())
    for proc in processes:
        _kill(proc)
    return len(processes)


def _kill(proc):
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except (OSError, AttributeError):
        try:
            proc.kill()
        except OSError:
            pass


def _sandbox_env(timezone_name, home):
    env = {key: os.environ[key] for key in SANDBOX_ENV_KEYS if os.environ.get(key)}
    env.update(HOME=home, TMPDIR=home, TZ=timezone_name or "UTC", NODE_NO_WARNINGS="1")
    env.setdefault("LANG", "C.UTF-8")
    return env


def _limit(proc, cpu_seconds):
    """CPU limit and lower priority, set after start (preexec_fn is unsafe in a threaded server)."""
    try:
        import resource
        if hasattr(resource, "prlimit"):
            resource.prlimit(proc.pid, resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds + 5))
    except (ImportError, OSError, ValueError):
        pass
    try:
        os.setpriority(os.PRIO_PROCESS, proc.pid, 10)
    except (AttributeError, OSError):
        pass


def _clip(text, limit):
    data = text.encode("utf-8")
    if len(data) <= limit:
        return text
    return data[:limit].decode("utf-8", errors="ignore") + "\n… (truncated)"


def run_script(config, context, timezone_name="UTC"):
    """One JavaScript attempt -> result dict; `value` holds the returned JSON text on success."""
    started = time.monotonic()
    info = node_info()
    if not info["available"]:
        return {"status": "failed", "httpStatus": None, "durationMs": 0, "summary": info["message"],
                "output": "", "error": info["message"]}
    try:
        runner = SANDBOX_FILE.read_text(encoding="utf-8")
    except OSError:
        return {"status": "failed", "httpStatus": None, "durationMs": 0, "summary": "The script runner is missing.",
                "output": "", "error": "cron_sandbox.js could not be read."}
    timeout = int(config.get("timeout", 30))
    memory = int(config.get("memoryMb", 64))
    argv = [info["path"], info["sandbox"], "--no-warnings", f"--max-old-space-size={memory}", "--stack-size=984"]
    if info["networkFlag"]:
        argv.append("--allow-net")
    argv += ["-e", runner]
    message = json.dumps({"code": config["code"], "context": context, "timeoutMs": timeout * 1000,
                          "maxOutput": MAX_SCRIPT_OUTPUT, "maxResult": MAX_RESULT_BYTES})
    lines, stderr_parts, timed_out = [], [], False
    with tempfile.TemporaryDirectory(prefix="younode-cron-") as home:
        os.chmod(home, 0o700)
        try:
            proc = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                    cwd=home, env=_sandbox_env(timezone_name, home), start_new_session=True)
        except OSError as exc:
            return {"status": "failed", "httpStatus": None, "durationMs": _ms(started),
                    "summary": "Node.js could not start.", "output": "", "error": type(exc).__name__}
        with _ACTIVE_LOCK:
            _ACTIVE[proc.pid] = proc
        _limit(proc, timeout + 2)

        def read_stdout():
            total = 0
            for raw in proc.stdout:
                total += len(raw)
                if total > MAX_SCRIPT_STDOUT:
                    _kill(proc)
                    break
                lines.append(raw)

        def read_stderr():
            data = proc.stderr.read(MAX_STDERR)
            stderr_parts.append(data)
            proc.stderr.read()  # drain the rest so the child never blocks

        readers = [threading.Thread(target=read_stdout, daemon=True), threading.Thread(target=read_stderr, daemon=True)]
        for reader in readers:
            reader.start()
        try:
            proc.stdin.write(message.encode("utf-8"))
            proc.stdin.close()
        except OSError:
            pass
        try:
            proc.wait(timeout=timeout + 1)
        except subprocess.TimeoutExpired:
            timed_out = True
            _kill(proc)
            proc.wait()
        finally:
            with _ACTIVE_LOCK:
                _ACTIVE.pop(proc.pid, None)
        for reader in readers:
            reader.join(2)
        for stream in (proc.stdout, proc.stderr):
            stream.close()
    return _script_result(lines, b"".join(stderr_parts), proc.returncode, timed_out, timeout, memory, _ms(started))


def _script_result(lines, stderr, returncode, timed_out, timeout, memory, duration):
    logs, result = [], None
    for raw in lines:
        try:
            item = json.loads(raw)
        except ValueError:
            continue
        if not isinstance(item, dict):
            continue
        if item.get("t") == "log":
            level = item.get("level") if item.get("level") in ("log", "info", "warn", "error", "debug") else "log"
            stamp = f"+{int(item.get('ms') or 0)}ms"
            logs.append(f"{stamp} {level.upper():5} {item.get('text', '')}")
        elif item.get("t") == "result":
            result = item
    output = "\n".join(logs)
    base = {"httpStatus": None, "durationMs": duration}
    if result and result.get("ok"):
        value = result.get("value")
        value_text = value if isinstance(value, str) else "null"
        if value_text != "null":
            output = (output + "\n" if output else "") + "→ Returned " + value_text
        summary = "Returned " + (value_text if len(value_text) <= 160 else value_text[:157] + "…") if value_text != "null" else (
            f"Finished · {len(logs)} log line{'s' if len(logs) != 1 else ''}")
        return {**base, "status": "success", "summary": summary, "output": _clip(output, MAX_SCRIPT_OUTPUT * 2),
                "error": "", "value": value_text}
    if timed_out:
        error = f"Stopped after the {timeout} s time limit."
        status = "timeout"
    elif result:
        error = str(result.get("error") or "The script failed.")
        status = "failed"
    else:
        text = stderr.decode("utf-8", errors="replace")
        if "heap out of memory" in text or "Allocation failed" in text:
            error = f"Ran out of memory (limit {memory} MB)."
        elif returncode and returncode < 0:
            error = f"Stopped by signal {-returncode} (time or output limit)."
        else:
            error = "The script ended without a result." + (f" {text.strip()[:300]}" if text.strip() else "")
        status = "failed"
    if result and result.get("stack"):
        output = (output + "\n" if output else "") + str(result["stack"])[:4000]
    return {**base, "status": status, "summary": error[:300], "output": _clip(output, MAX_SCRIPT_OUTPUT * 2),
            "error": error[:2000]}


# ---- Alerts ---------------------------------------------------------------------------------------------------------

def send_alert(url, fmt, title, text, details):
    """POST one alert. fmt 'json' sends {"text", "content", ...} (Slack, Discord, Google Chat, Mattermost, Telegram
    with chat_id in the URL); 'text' sends plain text (ntfy). Returns (ok, message)."""
    if fmt == "text":
        headers, body = [("Content-Type", "text/plain; charset=utf-8"), ("Title", title[:120].encode("ascii", "replace").decode())], text
    else:
        headers = [("Content-Type", "application/json")]
        body = json.dumps({"text": f"{title}\n{text}", "content": f"**{title}**\n{text}"[:1900], "title": title,
                           "message": text, **details}, ensure_ascii=False)
    try:
        response = request(url, "POST", headers, body, timeout=10, max_read=4096)
    except Exception as exc:
        return False, _failure_text(exc)
    if 200 <= response["status"] < 300:
        return True, f"Sent (HTTP {response['status']})."
    return False, f"The alert service answered HTTP {response['status']}."
