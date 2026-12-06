# Dependencies and integrations

## Python

Backend/tests primarily use Python standard library. requirements-agent.txt declares optional pypdf>=5,<7 for PDF extraction. Missing pypdf is handled as unavailable. No pyproject.toml, setup.py, Python lockfile or npm package manifest is tracked.

## Browser assets

assets/xterm/ contains vendored xterm.js, fit addon and licenses. assets/pdfjs/6.4.299/ contains PDF.js build, CMaps/fonts/WASM and notices. Do not update vendor trees without checking upstream version and license. No npm build is part of the main application.

## Optional runtimes/services

- OpenRouter HTTPS API in agent.py; key read server-side.
- Hugging Face downloads and llama.cpp-compatible runtime in local_ai.py.
- Docker Hub manifest/config lookup in hosting_registry.py.
- PRoot-Distro in hosting_runtimes.py; it is not Docker Engine.
- Node.js/npm/Git for source-based hosting.
- cloudflared, termux-wake-lock, termux-job-scheduler, Caddy, flock, setsid and network utilities are optional runtime tools; code checks availability in relevant paths.

Avoid installing/upgrading packages during normal app operation. For new dependencies, document need, bounds, licensing and resource impact. Never commit credentials, model weights or generated dependency trees.
