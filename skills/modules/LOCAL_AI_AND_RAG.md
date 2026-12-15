# Local AI, Agent and retrieval

agent.py is the file-focused OpenRouter assistant. It scans Shared, uses ignored local tag state, extracts bounded supported text/PDF excerpts, and accepts selected images under limits. External processing occurs only on an explicit OpenRouter path.

local_ai.py has a fixed GGUF registry (Qwen2.5 0.5B Q4_K_M and Qwen3.5 0.8B Q4_0 in current source), validates hashes/resources/runtime, launches local inference and uses loopback API. It does not silently fall back remotely.

rag.py indexes explicitly selected Shared text/PDF paths, hashes/chunks files and persists document chunks/jobs through app_db. Retrieval is local lexical ranking, not a vector DB. PDF text extraction needs optional pypdf; scanned PDF OCR is not implemented.

Clipboard mentions: context_mentions.py turns structured `mentions` from the three chat endpoints into bounded, untrusted clipboard context (`app_db.clipboard_candidates` ranks entries when the question is sent; there is no index). agent.ask masks secret-looking text and shares the 14k budget with selected files. local_ai places clipboard context first with up to 60% of its budget. The client composers share components/MentionMenu (`useMentions`, the `@` menu, chips, and the OpenRouter confirm via POST /api/context/preview). Details: docs/clipboard-mentions.md; tests: tests/test_context_mentions.py.

Relevant tests: tests/test_local_ai.py and portions of tests/test_platform.py. Preserve limits, safe path handling, fixed model IDs, no remote fallback, conversation scoping and secret-safe logs. Do not persist prompts.
