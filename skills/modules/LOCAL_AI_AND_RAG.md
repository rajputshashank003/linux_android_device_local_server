# Local AI, Agent and retrieval

agent.py is the file-focused OpenRouter assistant. It scans Shared, uses ignored local tag state, extracts bounded supported text/PDF excerpts, and accepts selected images under limits. External processing occurs only on an explicit OpenRouter path.

local_ai.py has a fixed GGUF registry (Qwen2.5 0.5B Q4_K_M and Qwen3.5 0.8B Q4_0 in current source), validates hashes/resources/runtime, launches local inference and uses loopback API. It does not silently fall back remotely.

rag.py indexes explicitly selected Shared text/PDF paths, hashes/chunks files and persists document chunks/jobs through app_db. Retrieval is local lexical ranking, not a vector DB. PDF text extraction needs optional pypdf; scanned PDF OCR is not implemented.

Relevant tests: tests/test_local_ai.py and portions of tests/test_platform.py. Preserve limits, safe path handling, fixed model IDs, no remote fallback, conversation scoping and secret-safe logs. Do not persist prompts.
