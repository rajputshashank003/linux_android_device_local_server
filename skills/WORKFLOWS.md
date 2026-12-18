# Workflows

## File request

Browser → authenticated FileHandler → safe_path/leaf validation → list/search/stream/upload/mutate → Shared only. Upload streams a bounded body to a temp file and places it only after completion. Preview uses controlled media handling.

## Agentic Chat

UI lists/creates owner-scoped conversations → selected conversation is loaded → /api/agentic/ask validates owner/id/question/provider/files → recent role-filtered history is passed to explicit local or OpenRouter provider → result is persisted → bounded owner/request/conversation activity is polled. A new chat must use a new conversation ID.

## Local document retrieval

Admin selects Shared paths → memory guard → rag.start validates paths → background extractor hashes/chunks → app_db persists docs/chunks/job → status endpoint reports progress → local lexical retrieval supplies relevant chunks. Interrupted indexing is surfaced rather than left falsely running.

## Local model

User selects fixed model → status validates installation/hash/runtime/resources → explicit download or activation → controlled local inference process and loopback API → readiness polling → chat. Unload/optimization are explicit. No remote fallback.

## Hosting

Admin selects OCI reference or distinct Node-source flow → backend validation → ID/port allocation and metadata/private config → background preparation/start → configured HTTP path readiness → status/logs/publication. Stop/restart/delete are serialized per deployment. PRoot compatibility is limited.

## Browser terminal

Authenticated Dev page checks/list sessions → reuses session ID where possible → creates PTY only if required → authenticated ticket API issues one-use origin/session/purpose ticket → /ws/dev streams bounded cursor-based output and input/resize/heartbeat/reauth → disconnect retains shell for grace → explicit close/idle expiry terminates owned process. Shells live in the shell host (pty_host.py) and survive backend restarts and hand-overs; a device restart, Android killing Termux or a full supervisor stop ends them.

## Termux

Service command ensures single manager and private password config → detached lan_host manager → managed backend/LAN/mDNS/existing tunnel children → authenticated readiness and separate network probes → bounded restart backoff/state. Boot hook requests startup after Android boot; cannot bypass force-stop. Updates: `myforever_service.sh deploy` → git pull --ff-only → compile check → client build if changed → hand-over restart (new server ready before the old one stops) → result from handover.json.
