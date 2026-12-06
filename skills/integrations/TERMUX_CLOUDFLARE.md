# Termux, LAN and Cloudflare operations

run_myforever.sh is a foreground standalone server path. myforever_service.sh/start_myserver.sh operate the persistent Termux manager. lan_host.py --manage-server supervises identified backend/network children. lan_access.py is the local port-80 proxy to port 8000; lan_network.py detects Wi-Fi IPv4; mdns_advertise.py publishes local discovery name. termux/boot/10-myforever.sh is copied to Termux's boot directory by setup instructions. myforever_android_watchdog.sh is an optional JobScheduler fallback.

Tunnel credentials/config stay outside Git. Do not create another cloudflared connector, alter DNS or print token files during routine changes. The process/metrics probe is not proof of external reachability. Termux supervisor and Android jobs cannot override force-stop. Read README.md, docs/termux-reliability.md and docs/termux-edge-case-audit.md before operations.

Before production changes, identify the actual live root, manager, DB and backup process. A checkout update may not update a separate live copy. Avoid production reboot, force-stop and destructive tests without an approved window.
