# Web terminal and reliability

dev_terminal.py uses Python pty.fork to run interactive Termux bash/zsh as the Termux app user. It supports bounded output replay, resize, input, one-use ticket hashes, origin checks, controller/auth lease, idle cleanup and explicit close. dev.html uses bundled xterm and reconnect state. Browser transport reconnect can retain a shell; backend/device restart cannot preserve PTY state. Treat Dev as full shell access.

myforever_service.sh is the operator CLI. It starts detached lan_host.py --manage-server and uses process identity/locks. lan_host.py manages backend, LAN proxy, mDNS and configured tunnel children, checks authenticated readiness and network layers, backs off retries and persists through reliability_state.py. termux/boot/10-myforever.sh is boot startup source; optional JobScheduler can be deferred by Android.

These mechanisms run inside the Termux app package. They cannot reliably restart a force-stopped package, power on the device, prevent all Android memory kills, thermal shutdown or network loss. Recents swipe/device behavior is device-dependent. See docs/termux-edge-case-audit.md; historical results are not fresh tests.
