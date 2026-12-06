# Development guide

## Local setup

Use Python 3. From repository root create Shared if absent and run bash run_myforever.sh. Visit http://127.0.0.1:8000/admin; / is the public landing. This foreground launcher is not the persistent supervisor. Optional PDF support: python -m pip install -r requirements-agent.txt.

For a persistent Termux deployment, read README and the reliability docs first; use the existing start_myserver.sh and myforever_service.sh commands. Do not start another production server on port 8000.

## Checks

- python -m unittest discover -s tests -q
- python -m execution_engine.diagnostics
- python -m py_compile server.py app_db.py hosting.py dev_terminal.py local_ai.py lan_host.py
- bash -n myforever_service.sh myforever_android_watchdog.sh termux/boot/10-myforever.sh
- python scripts/validate_knowledge.py

There is no frontend build command. If editing inline JS, run Node syntax checks on temporary extracted blocks when Node exists.

## Debugging

Use tests and redacted private logs. Never print password/token files or full environment values. Health endpoints require auth. Before live changes, identify actual served root, supervisor, DB and backup procedure; checkout changes may not update another live copy.
