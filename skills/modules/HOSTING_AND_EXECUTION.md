# Hosting and execution

hosting.py is the authenticated single-admin app controller. hosting_registry.py performs Docker Hub manifest/config preflight. hosting_runtimes.py reports capability inventory and exposes PRoot-Distro adapter. execution_engine/ is a separate diagnostics module.

## Backends

- PRoot-Distro OCI: supported registry image path and entrypoint execution for compatible images. It is not Docker Engine, does not supply kernel namespaces/cgroups, strong isolation, arbitrary volumes/networking, enforced RAM/CPU limits or Docker HEALTHCHECK.
- Termux Node source: separate Git source workflow using available Node/npm. Do not say a Docker image is running when this workflow was used.
- Docker/rootless/remote: inventory may report capability status. A docker CLI is not proof of a working daemon. No remote host is implicitly configured.

## Lifecycle

Validate → assign ID and unique port → persist hosted_apps row/private config → async prepare/start → configured HTTP health path → status/logs/proxy. Per-app locks serialize lifecycle. PID/start identity reduces PID reuse mistakes. Recovery reattaches or restarts previously active rows once per server start. Deletion is per-app and cleans only app-specific runtime/config/log paths.

Public data omits environment values. Logs are bounded/redacted. Public HTTP route requires configured separate origin and maps only registered apps. PRoot runs with the Termux user's permissions and is not hostile-code isolation; restrict deployments to trusted images.

The proxy returns 502 when an app is unreachable, normalises the request Content-Length, and ends unknown-length responses by closing the connection (never chunked on HTTP/1.0). Stop and failure paths kill the whole process group. Child processes (git clone, npm ci, proot) run with `_child_environment()`, which drops server secrets.

Relevant tests: tests/test_hosting.py, tests/test_features_audit.py. Separate mocked unit checks from real device OCI tests; docs/hosting-platform-final-report.md is historical unless freshly checked.
