# Dependencies and integrations

## Python

Backend/tests primarily use Python standard library. requirements-agent.txt declares optional pypdf>=5,<7 for PDF extraction. Missing pypdf is handled as unavailable. There is no pyproject.toml or setup.py. The staged frontend uses the pinned `client/package-lock.json`; `client/node_modules/` is not committed.

## Browser assets

assets/xterm/ contains vendored xterm.js, fit addon and licenses. assets/pdfjs/6.4.299/ contains PDF.js build, CMaps/fonts/WASM and notices. Do not update vendor trees without checking upstream version and license. The in-progress frontend build uses React 18, TypeScript, Vite, React Router, Tailwind CSS v4, Lucide, Framer Motion, React Hot Toast, Vitest, Testing Library, Playwright and ESLint. No Axios or npm xterm package is used; xterm is vendored under `assets/xterm/`. Vite/Tailwind are dev dependencies. The Python server serves committed `client/dist` pages and `/static/<file>` assets only while `MYFOREVER_REACT_PAGES` is non-empty; with the default empty value `/static/` requires auth and returns 404, and legacy pages are served. Framer Motion transitive `motion-dom`/`motion-utils` versions are pinned with npm overrides for the selected Framer Motion version.

## Optional runtimes/services

- OpenRouter HTTPS API in agent.py; key read server-side.
- Hugging Face downloads and llama.cpp-compatible runtime in local_ai.py.
- Docker Hub manifest/config lookup in hosting_registry.py.
- PRoot-Distro in hosting_runtimes.py; it is not Docker Engine.
- Node.js/npm/Git for source-based hosting.
- cloudflared, termux-wake-lock, termux-job-scheduler, Caddy, flock, setsid and network utilities are optional runtime tools; code checks availability in relevant paths.

Avoid installing/upgrading packages during normal app operation. For new dependencies, document need, bounds, licensing and resource impact. Never commit credentials, model weights or generated dependency trees.
