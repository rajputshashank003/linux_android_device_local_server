# Project overview

## Purpose

YouNode (repository name linux_android_device_local_server) is a self-hosted file workspace and application server. Its core is a Python http.server application that serves files from the repository shared/ directory and provides an authenticated browser UI. It is designed for Android Termux and ordinary Python environments.

## Name

YouNode was previously called MyForever, and its interface showed the name MyFile. Only the name people see changed: scripts, environment variables and saved browser settings keep their `myforever` names (`run_myforever.sh`, `myforever_service.sh`, `MYFOREVER_*`, `myforever-*` keys), so existing installs and Termux services keep working.

## Features in tracked source

- Authenticated file browsing, search, upload/download, preview, ZIP, folder and file operations, plus a shared smart clipboard (SQLite history with search, pins, titles and folders).
- Public informational landing page at / and a private admin application at /admin.
- File-grounded OpenRouter assistant, conversation-based Agentic Chat, optional local GGUF inference and SQLite-backed local document retrieval/PDF summaries.
- Authenticated in-memory global chat, event/audit logs, health/resource snapshots, read-only SQLite explorer and a PTY-backed web terminal.
- Administrator-managed application hosting: constrained PRoot-Distro OCI workflow and a separate Termux Node.js/Git source workflow. This is not a general Docker Engine.
- Cron jobs: scheduled HTTP requests, health checks and sandboxed JavaScript with a persistent run queue, catch-up after downtime, alerts and a run history that is never deleted ([docs/cron-jobs.md](../docs/cron-jobs.md)).
- Optional LAN proxy/mDNS and Termux-oriented supervisor/boot hook.

Feature presence in source is not proof of live configuration, external reachability, model availability or a running deployment. Consult subsystem docs and tests.

## Technology

Python 3, primarily standard library; optional pypdf for PDF extraction. One ThreadingHTTPServer backend in server.py. HTML documents contain vanilla JavaScript/CSS. SQLite is local. WebSockets are implemented directly. Bundled xterm.js renders the terminal. Optional integrations include OpenRouter, llama.cpp-compatible local inference, Docker Hub manifest lookup, PRoot-Distro, Node/npm/Git and Termux process tools.

## Architecture

server.py owns HTTP routing, authentication, same-origin mutation checks, file boundaries and dispatch. app_db.py owns SQLite. ui.html is the main single document with tab state; hosting.html and dev.html are separate documents. The Termux manager is separate from request serving. See ARCHITECTURE.md and BACKEND.md.

## Status

The tracked project has unittest suites across platform, AI, hosting, terminal, execution diagnostics, logs and Termux persistence. Do not infer the live server state from repository files. The knowledge-system branch started at origin/main commit ba0fcd9; check Git for current status. This docs task does not change production.
