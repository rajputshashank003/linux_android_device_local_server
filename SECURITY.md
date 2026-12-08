# Security policy

MyForever serves your private files and can run a terminal and host apps on your device, so security reports are taken seriously.

## Reporting a vulnerability

Please report vulnerabilities **privately** through GitHub: open the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/rajputshashank003/linux_android_device_local_server/security/advisories/new)). Do not open a public issue, discussion or pull request for a security problem.

Include what you can: affected version or commit, a description, steps to reproduce, and the impact you expect. You should get an acknowledgement within 7 days. Fixes are released as soon as practical, and reporters are credited in the advisory unless they prefer otherwise.

## Supported versions

Only the latest release and the `main` branch receive security fixes.

## Scope and deployment notes

In scope: authentication bypass, access to files outside `shared/`, cross-site request forgery or cross-origin WebSocket access, command injection, terminal or hosting sandbox escapes beyond what the signed-in admin is already allowed to do, secrets written to logs, and denial of service from a single unauthenticated request.

Keep in mind when deploying:

- Everything except the public landing page requires HTTP Basic authentication. Use a strong password and serve it over HTTPS (for example through a Cloudflare Tunnel) whenever it is reachable beyond your own device or LAN; Basic auth over plain HTTP exposes the password on the network.
- The signed-in admin can open a shell (`/dev`) and run hosted apps. Treat the admin password like a device login.
- Local AI inference stays on loopback and never falls back to a remote provider silently.

See [skills/SECURITY.md](skills/SECURITY.md) for the security model maintained with the code.
