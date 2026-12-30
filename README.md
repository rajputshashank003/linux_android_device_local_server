# YouNode — local file server for Termux and Python


## Repository knowledge for coding agents

AI coding agents should begin with [AGENTS.md](AGENTS.md), [skills/README.md](skills/README.md), and [skills/agents/UNIVERSAL_AGENT_INSTRUCTIONS.md](skills/agents/UNIVERSAL_AGENT_INSTRUCTIONS.md). The portable [summary.md](summary.md) provides a compact handoff; task-specific architecture, API, database, security, operations, and test notes are indexed in skills/. Keep relevant docs current when implementation changes.

YouNode was previously called MyForever, and its interface showed the name MyFile. Only the name people see changed: scripts, environment variables and saved browser settings keep their `myforever` names (`run_myforever.sh`, `myforever_service.sh`, `MYFOREVER_*`, `myforever-*` keys), so existing installs and Termux services keep working.

YouNode is a password-protected file manager that runs on your device. It uses Python's standard library, so the core server does not need pip packages, a database, root access, or a Cloudflare account.

The server listens on port `8000` and serves files from the `shared/` folder beside the scripts. The public landing page is at `/`; the existing password-protected application is at `/admin` (and the existing dedicated routes remain available). The first run creates the Shared folder if needed and asks you to choose a password for the current server session. Sign in with username `admin` and that password. An optional **Agent** tab can search supported documents and answer questions through OpenRouter; it requires your own OpenRouter API key and sends selected excerpts to that provider.

## Fastest local start

After downloading or cloning this repository, open a terminal in its folder and run:

```sh
bash run_myforever.sh
```

Open this address on the same device:

```text
http://127.0.0.1:8000/admin
```

The public landing page is available at `http://127.0.0.1:8000/`. Keep the terminal running while you use the server. Press **Ctrl+C** in that terminal to stop it. Restart with the same command; you will choose a password again for the new session.

## Install on Android with Termux

1. Install Termux from a trusted distribution source and open it.
2. Install Python and Git:

   ```sh
   pkg update
   pkg install python git
   ```

3. Clone this project and enter its folder:

   ```sh
   git clone https://github.com/rajputshashank003/linux_android_device_local_server.git
   cd linux_android_device_local_server
   ```

4. Optional, for the new interface: install Node.js (`pkg install nodejs-lts`). `run_myforever.sh` then builds the React client automatically, in the background after the server has started (the classic interface is shown until it is ready; reload the page afterwards). Without Node.js the classic interface is served; you can also download the prebuilt bundle from the [Releases](https://github.com/rajputshashank003/linux_android_device_local_server/releases) page instead of cloning.

5. Start YouNode:

   ```sh
   bash run_myforever.sh
   ```

6. Open `http://127.0.0.1:8000/admin` to sign in to the private application, or `/` for the public landing page.

To use Android shared storage, copy files into the repository's `shared/` directory using a file manager, or grant Termux storage access with `termux-setup-storage` and copy files from the resulting `~/storage/shared/` path. YouNode only serves files inside its own `shared/` folder.

## Keep YouNode running in Termux

The Termux deployment uses the existing `lan_host.py --manage-server` supervisor. It manages the app server, LAN proxy, mDNS, and the already-configured Cloudflare connector; it does not create another tunnel. The detached manager uses `setsid` when available (with a `nohup` fallback) so it is not tied to the interactive shell or terminal session. It retries an exited `server.py` with bounded exponential backoff, checks the authenticated local API/database readiness every 30 seconds, and restarts only its own backend child after three consecutive application-health failures. A database-unavailable or authentication-unverified response is logged and does not trigger a blind restart loop. It also checks aggregate available RAM and storage once per minute; low memory causes a warning only, never termination of unrelated apps or automatic file cleanup. Set `MYFOREVER_HEALTH_INTERVAL_SECONDS` (10–300), `MYFOREVER_HEALTH_FAILURE_THRESHOLD` (2–10), and `MYFOREVER_LOW_MEMORY_WARNING_MB` (128–2048) before starting to tune these checks.

Unattended boot needs the server password available privately. The old password prompt only kept the password in the running process, so it cannot be recovered after that process has stopped. If you know the existing password, save that same password; if it was only in memory and is now lost, choose a new password. This does not overwrite an existing password file:

```sh
bash myforever_service.sh configure-password
```

Then start and inspect the service:

```sh
bash start_myserver.sh             # detached persistent supervisor
bash myforever_service.sh status
bash myforever_service.sh health  # authenticated API/database, memory, storage, tunnel metrics
bash myforever_service.sh logs
bash myforever_service.sh restart  # restarts only the file server, without downtime (hand-over)
bash myforever_service.sh deploy   # git pull --ff-only, check, rebuild the client if needed, restart without downtime
bash myforever_service.sh recovery-test # intentionally restarts the managed backend and waits for health
bash myforever_service.sh stop     # stops its supervisor and owned children
```

### Updating without downtime

`bash myforever_service.sh deploy` pulls the latest code, checks that the changed Python files compile, rebuilds the React client if it changed (the current build is served until the new one is ready), then restarts the server with a **hand-over**: the new server starts beside the old one on port 8000 and the old one stops only once the new one is ready, finishing the requests it was serving. The site never refuses a request, terminal shells keep running (a browser terminal reconnects within a second or two), and a new server that fails to start is stopped while the old one keeps serving. It is safe to run from the browser terminal, for example by asking Codex to deploy. Changes to the supervisor or the terminal shell host (`lan_host.py`, `pty_host.py`, `pty_protocol.py`, `dev_terminal.py`, `reliability_state.py`, `lan_network.py`, `handover.py`) take full effect only after a full restart (`stop`, then `start`, from the Termux app), which ends open shells; `deploy` says when that is needed. The first deploy of this feature itself is restarted the old way; restart the supervisor once to enable hand-overs. Details: docs/termux-reliability.md, "Zero-downtime restarts and deploys".

For an interactive foreground supervisor, use `bash start_myserver.sh --foreground`. `bash run_myforever.sh` remains the standalone foreground server command; it is not crash-supervised and does not start the LAN/tunnel manager.

To request automatic start after Android reboots:

1. This device is running the Google Play Termux build (`googleplay.2026.10.09`), whose boot-script support is integrated into the main app; a separate Termux:Boot install is not required. The checked-in hook is `termux/boot/10-myforever.sh`. To install it in this checkout, run `mkdir -p ~/.termux/boot && cp termux/boot/10-myforever.sh ~/.termux/boot/ && chmod 700 ~/.termux/boot/10-myforever.sh`. For F-Droid/GitHub Termux builds, install Termux:Boot from the exact same signing source as Termux, open it once, and do not mix APK sources.
2. The boot hook waits for Android startup, then idempotently calls the service manager, which requests a wake lock when `termux-wake-lock` is available. It does not start a second Cloudflare connector. Enable/allow Termux's boot/background permission in Android if shown.
3. On Samsung, set Termux battery use to **Unrestricted**, allow background activity, remove Termux from Sleeping/Deep sleeping apps, and enable Auto start if the firmware offers it. Settings labels vary by Android/One UI version.
4. On this Google Play Termux build, `termux-wake-lock` is provided by `termux-tools` and is invoked by the supervisor; this command returned successfully, but Android did not expose a readable lock-state confirmation in this session. Other Termux distributions may require the matching Termux:API app/package. To release the wake lock intentionally, run `bash myforever_service.sh stop` (which requests unlock) or `termux-wake-unlock` after stopping the service.

Android can still terminate background processes. The supervisor recovers its managed app and tunnel children, but no process inside Termux can reliably restart the supervisor after Android force-stops the Termux app; the installed boot hook runs after device reboot, not after every app-process kill. Swiping Termux away may be tolerated on some builds; **Force stop** blocks background/boot execution until Termux is opened again. A wake lock reduces CPU sleep but increases battery use and heat and cannot prevent every kill. After reboot, Android may require the tablet to be unlocked before Termux can access its private app storage and password file; verify with `bash myforever_service.sh status`, `bash myforever_service.sh health`, and `bash myforever_service.sh logs`. Cloudflare reconnection is independent of local backend health; a public outage caused by Wi-Fi/internet loss cannot be repaired by restarting the backend. For independent alerts, configure an external uptime monitor to request the existing public HTTPS homepage at a modest interval (for example, every 5 minutes) and alert after 3 failures; an unauthenticated 401 can be accepted as reachability if that is the configured page behavior. External monitoring can alert but cannot restart this tablet. The supervisor records every outage it can detect: if it was killed (no clean shutdown) or paused by Android for over a minute, the next run logs how long it was down and the last memory, network and tunnel state it saw. Read them on the Logs page under **outages**. To learn why Android killed Termux, run `adb shell dumpsys activity exit-info com.termux` from a computer and match the times. Use `bash myforever_service.sh recovery-test` only when a brief local backend restart is acceptable; it leaves hosted applications, data, and the tunnel configuration intact.

## Phase 1 execution-engine diagnostics

The optional Termux execution-engine foundation is isolated from the file server. It does not install a runtime, run images, change the server, or expose an API. See [`execution_engine/README.md`](execution_engine/README.md) for the runtime evaluation and limitations. Run its local-only checks with:

```sh
python -m execution_engine.diagnostics
```

A passing process/filesystem/loopback probe does not mean Docker/OCI image execution is verified. The diagnostics report OCI support separately.


### Recovery matrix

| Failure | Automatic action | Manual action if recovery fails |
| --- | --- | --- |
| `server.py` exits | The supervisor restarts its managed child with a 2–60 second bounded backoff. | Run `bash myforever_service.sh logs` and `bash myforever_service.sh health`. |
| Local API/database readiness fails three checks | Restart only the backend child, unless the database itself reports unavailable or auth cannot be verified. | Inspect the SQLite/storage state; do not delete or recreate the database. |
| SQLite reports unavailable | Keep the backend process alive and log one diagnostic until status changes. | Check persistent storage availability and `bash myforever_service.sh health`. |
| `cloudflared` exits | Retry the existing connector with bounded exponential backoff and jitter (first retry about 16–24 seconds), using the same private token file. A running connector with no edges is observed for five minutes before a tunnel-only restart. | Inspect `cloudflared.log`; do not replace the tunnel or token. |
| Wi-Fi disconnects | Keep the file server running; retry the LAN proxy after networking returns. The tunnel handles its own network reconnects. | Restore Wi-Fi and check `status`; local/public access still needs its respective network. |
| Low available RAM | Record pressure and preserve core hosting; existing model-load guards reject unsafe loads, and new optional document-index jobs are deferred below the configured threshold. No unrelated apps are killed and no files are deleted. | Unload optional local AI/model work through its existing UI if needed; retry deferred indexing after memory recovers. |
| Supervisor or Termux process is killed | The boot hook can start the stack after a device reboot, when Android invokes it. It cannot self-restart after Android force-stops Termux. | Open Termux and run `bash ~/myforever_service.sh start`; check Android battery/background settings. |
| Device is force-stopped, powered off, or has no network | No on-device automatic recovery is guaranteed. | Reopen Termux after force-stop; restore power/network. An external uptime monitor can alert but cannot restart the tablet. |

## Install on Linux or macOS

Install Python 3 and Git with your operating system's package manager (and Node.js 20+ for the new interface; it is built in the background on start), clone the repository, then run:

```sh
git clone https://github.com/rajputshashank003/linux_android_device_local_server.git
cd linux_android_device_local_server
bash run_myforever.sh
```

Open `http://127.0.0.1:8000/` on that computer. The server binds to all network interfaces so other devices on your private Wi-Fi can also connect using this computer's LAN IPv4 address, for example `http://192.168.1.25:8000/`. Allow that connection only on a trusted private network if your operating system firewall asks.

## Windows

Install Python 3, download or clone this repository, open PowerShell in the project folder, and run:

```powershell
New-Item -ItemType Directory -Force shared
py -3 server.py
```

Open `http://127.0.0.1:8000/`. To stop the server, press **Ctrl+C** in PowerShell. (The Bash helper scripts are for Termux, Linux, and macOS.)

## Optional: use your own Cloudflare Tunnel

Cloudflare is **not needed** for local or same-Wi-Fi access. For access from outside your home network, use your own Cloudflare account and tunnel; do not share your tunnel token or put it in this repository.

1. Start YouNode and leave it running.
2. Install `cloudflared` for your operating system using Cloudflare's official instructions.
3. In Cloudflare Zero Trust, create or select a tunnel and configure a public hostname to forward to:

   ```text
   http://127.0.0.1:8000
   ```

4. Use Cloudflare's own connector instructions to run that tunnel on the same device. Keep the tunnel credential private.
5. Visit the HTTPS hostname Cloudflare assigns/configures. YouNode should still ask for its `admin` password.

A custom domain requires a domain managed by the relevant Cloudflare zone and an appropriate DNS route. This repository does not create tunnels, edit DNS, or contain anyone's Cloudflare credentials. The server must stay running for the tunnel to reach it.

## Optional: enable the file Agent

The Agent tab lists and lets you tag files/folders in `shared/`, then searches up to 500 supported documents and answers from relevant excerpts. It does not rename, move, upload, or delete files. Tags are stored separately in the ignored local file `.myforever_agent.json` and are not uploaded to GitHub. Supported text includes common TXT, Markdown, CSV, JSON, YAML, source-code, and log formats; PDF text extraction is optional through `pypdf`. JPG/JPEG, PNG, WebP, and GIF images can be analyzed when explicitly selected with the vision model. Images are limited to 5 MiB each, three per request, and 8 MiB total. Other binary files are listed and taggable but are not analyzed.

1. Create your own API key in your OpenRouter account. The key is not included in this repository.
2. In Termux, run:

   ```sh
   bash configure_openrouter.sh
   ```

   Paste the key when the terminal asks; input is hidden. The script stores it outside the repository in `~/.config/myforever/openrouter_key` with private file permissions. Never put a key in `server.py`, `ui.html`, chat, or GitHub.
3. Start YouNode and open the **Agent** tab. The key is read by the server and never sent to the browser.
4. For PDF question answering, install the optional pure-Python extractor, then restart the server:

   ```sh
   python -m pip install -r requirements-agent.txt
   ```

   Without `pypdf`, PDFs remain visible and taggable but their text is not included in answers.

The default model is Nemotron 3 Ultra through OpenRouter's free endpoint. The model menu also includes a vision model for selected images, plus other free model options. Free model availability, provider logging practices, rate limits, and quality can change. The Agent locally caps requests at 45 per 24 hours and spaces requests by at least three seconds; these local counters reset when the server restarts. The provider receives the question and up to 14,000 characters of selected/retrieved text, plus only images explicitly selected for that request. It does not upload the entire `shared/` folder. Free providers may log prompts for service improvement, so do not select private, personal, or confidential content unless you accept sending it to OpenRouter and its selected provider. The Agent requires internet access from the server device.

## Optional: Direct Domain Hosting (experimental)

Direct Hosting is independent of both `myserver.local` and Cloudflare Tunnel. It uses a separately managed Caddy reverse proxy on this Android device and forwards to the existing authenticated `127.0.0.1:8000` service. It does not expose port 8000 or change DNS by itself.

On Termux, run diagnostics from the repository directory:

```sh
python direct_host.py diagnose
```

This checks the local origin, the observed outbound IPv4/IPv6, DNS authority and records, and local port availability. An outbound public IP lookup is not proof that inbound connections work. A private Android Wi-Fi address means router forwarding is normally required; router WAN details are needed to distinguish router NAT from ISP CGNAT. Test from a device on a different network before considering hosting live.

Prepare a dedicated hostname configuration (this only writes private local files):

```sh
python direct_host.py configure direct.example.com
```

Review the displayed authoritative DNS provider. Add a DNS-only `A` record for that dedicated hostname at the provider that is actually authoritative, pointing to the current public IPv4. Do not replace existing website, mail, or Cloudflare records. If the address changes, update that record manually unless the supported GoDaddy updater is explicitly configured. The optional GoDaddy updater only works when GoDaddy is authoritative and updates a reviewed, existing single A record; it is unavailable while another DNS provider is authoritative. If GoDaddy becomes authoritative after reviewing and copying every required record, configure it with `python ~/direct_host.py configure-godaddy example.com direct --confirm-host direct.example.com`; the terminal prompts for the API key and secret using hidden input. Do not put credentials in a command, browser, or repository.

On a router with a public WAN address, forward external TCP 80 to the Android device's current LAN address on port 8080, and TCP 443 to that device on port 443. Keep a stable LAN address/DHCP reservation. If the ISP blocks inbound traffic or uses CGNAT, request a public address from the ISP; DNS and certificates cannot bypass that restriction. The Android device must permit Termux background activity.

After DNS and router setup, install Caddy from the Termux package repository (`pkg install caddy`), review the generated configuration, then start only after the app confirms the prerequisites and you type the configured hostname. Caddy obtains and renews a trusted HTTPS certificate when public DNS and validation ports work. Setup/start commands are also available from the authenticated Direct Hosting tab. Stop only this optional proxy with `python direct_host.py stop`; inspect state/logs with `python direct_host.py status` and `python direct_host.py logs`.

Direct hosting is not enabled by default. Public access exposes the authenticated file manager to the internet; use a strong unique password. Android may suspend background processes or lose network connectivity, so continuous uptime is not guaranteed. No direct internet route or certificate is claimed until tested externally.

## Switch between the new and classic interface

The React interface is the default. The classic (legacy) pages are still shipped and you can switch at any time:

- In the browser: open the menu (top right) and choose **Classic interface**, or visit `/ui?mode=legacy`. From the classic pages use **Switch to new interface**, or visit `/ui?mode=react`. `/ui?mode=default` clears your choice. The choice is stored per browser in a cookie.
- For the whole server: start it with `MYFOREVER_FRONTEND=legacy`.
- Per page: `MYFOREVER_REACT_PAGES=landing,admin` serves only those pages with React.

If `client/dist` is missing (no Node.js and no release bundle), the server serves the classic pages automatically. Build it any time with `bash scripts/build_client.sh`; set `MYFOREVER_SKIP_CLIENT_BUILD=1` to skip the automatic build on start. Start scripts never wait for the build: the server starts first, the build runs in the background (log: `~/.local/state/myforever/client-build.log`) and is swapped in only when it succeeds, so a failed build leaves the previous interface in place.

## Useful project commands

The simple local launcher starts only the Python file server:

```sh
bash run_myforever.sh
```

The Termux supervisor starts the existing server and attempts the local Wi-Fi proxy and mDNS services. It may also run the already-configured Cloudflare connector:

```sh
bash start_myserver.sh
```

Run Termux diagnostics with:

```sh
bash diagnose_myserver.sh
```

The server uses port `8000` by default. The startup scripts launch the existing server; do not run a second copy on a different port for the normal setup.

## Files, privacy, and security

- Put files you want to manage in `shared/`. That folder is ignored by Git and is not part of the project upload.
- The app's file operations stay within `shared/`; path traversal and symlink access are rejected.
- Authentication is enabled. Choose a strong password. The password is held only for the running server session and is not written to project files.
- Local access uses HTTP. On an untrusted network, HTTP does not encrypt passwords or file contents. Use a trusted private network or a properly configured HTTPS tunnel for remote access.
- Do not port-forward port `8000` directly from your router. For internet access, use a tunnel and keep its credentials private.
- Chat messages are held in memory and reset when the Python server stops. Clipboard history is stored in the private SQLite database outside `shared/`. This project does not record video calls.
- Android may suspend background apps. Keep Termux open and disable battery optimization for Termux if you need it to stay active; Android can still stop processes.

## What is included

- Password-protected file browsing, upload, download, preview, rename, move, delete, search, and ZIP operations.
- Responsive UI from 280 px phones to large monitors: a signed-in home page (`/home`) with an Ask bar that starts an Agentic chat and a live device brief, a **Tools** workspace (Files, Agent, Clipboard, Chat, Health, Logs, Direct Hosting, Database), an **Open beside** rail to use a tool next to any page (a bottom tab bar and half-height sheets on phones), light and dark themes, tooltips on every icon, and an automatic lite mode for low-end phones (no blur or animation). PDF.js previews and file-list loading placeholders.
- Smart shared clipboard: SQLite history with search, pinned entries, custom titles, folders and bulk actions ([guide](docs/smart-clipboard.md)), plus in-memory global chat.
- Cron jobs (Tools → Cron): call an API, watch a site or route, or run a short JavaScript function on a schedule, with per-job timezones, retries, alerts and a history that is never deleted. Runs wait in a queue sized for a phone or 4 GB tablet, and runs missed while YouNode was off are caught up when it comes back. JavaScript jobs need Node.js 20+ (`pkg install nodejs-lts`) ([guide](docs/cron-jobs.md)).
- `@clipboard` in agent chats: type `@` in Agentic or the Agent tool to use all, pinned, unsorted or one folder's clipboard entries as context. They stay on the device with the local model; OpenRouter shows the matching titles first and hides secret-looking text ([guide](docs/clipboard-mentions.md)).
- Authenticated Agent and Agentic Chat, OpenRouter providers, private llama.cpp models, persistent local conversations, bounded PDF summaries, selective local document indexing, and local lexical retrieval.
- Optional Termux LAN proxy, mDNS responder, startup supervisor, and diagnostics.
- Browser terminal (`/dev`) for the Termux shell: GPU rendering where the device supports it (Settings → Rendering → Compatibility turns it off), smooth touch scrolling, output flow control so large output never freezes the page, automatic reconnects, clickable links, and two terminals side by side. Shells run in a separate shell host, so they keep running when the backend restarts (an update that changes the shell host itself still ends them). Codex keeps its history inside its own full-screen view; run `codex --no-alt-screen` to scroll it with the terminal's own scrollback instead.

Application metadata, conversation history, and local document chunks use a private SQLite database; no external database service is required.

## Optional: Local AI (experimental, CPU-only)

The Agent tab includes a separate **Local AI** provider. It uses the Termux `llama-cpp` package and an official Qwen2.5 0.5B Instruct Q4_K_M GGUF model. The model is approximately 491 MB and Apache-2.0 licensed. The model manager downloads it only after the user presses **Download model** and confirms. Downloaded weights and state live under private Termux paths (`~/.local/share/myforever/models` and `~/.config/myforever`), outside `shared/`; they are not served by the file browser or committed to Git.

On Termux, install the lightweight native runtime once:

```sh
pkg install llama-cpp
```

Restart YouNode using the existing startup method so its authenticated Local AI routes are loaded. In the Agent tab, choose **Local AI**, review device memory and storage status, press **Download model**, then **Load model**. No model is downloaded or loaded at startup. Loading is blocked unless at least 1,200 MiB is currently available. Defaults are a 1,536-token context, two CPU threads, one request slot, a 384-token output cap, and a five-minute inference timeout. These are conservative settings, not a promise of performance or memory use; Android may still terminate an inference process under memory pressure. Use **Unload model** to release it. Deletion requires a separate confirmation.

The app verifies the downloaded model with its published SHA-256 before installation. Local inference requests go only to a `llama-server` process bound to `127.0.0.1:8765`; that port is not added to the website or tunnel. All model-management and chat routes use the existing YouNode authentication. Local AI has no fallback to OpenRouter. Selected text and PDFs are parsed locally; scanned PDFs require OCR, which this text-only model does not provide. Image pixels are not sent to Local AI. PDF summarization is chunked and capped at 40,000 extracted characters / 20 chunks and uses temporary request memory only. The separate Agentic Chat history is persisted in a private SQLite database. Existing Agent tab request state remains bounded; local retrieval uses a small lexical index rather than an embedding/vector service.

Model download requires internet once. After a verified download, the model itself can run without internet; the website must still be reachable by the browser through your existing local or public hosting path. When you access the website through Cloudflare Tunnel, site traffic still uses that existing network route; Local AI simply avoids calls to external AI providers. No DNS, tunnel, server port, or authentication configuration is changed for this feature. OpenRouter remains a separate provider and still sends its prompts/selected files to external model services.

Useful Termux checks (from the project directory):

```sh
python -c 'import local_ai,json; print(json.dumps(local_ai.status(),indent=2))'
python -c 'import local_ai,json; print(json.dumps(local_ai.unload(),indent=2))'
```

If the model process fails, inspect **View local logs** in Model management. The file server remains available when Local AI is missing or fails. The local model has not been bundled in this repository.


## Termux reliability and recovery

The existing Termux supervisor persists service state, distinguishes local/Wi-Fi/internet/tunnel/public-route health, bounds recovery retries, and exposes authenticated operational status in the Health Endpoint tab. Android force-stop, power loss, and physical boot delivery remain platform-dependent. Terminal shells run in a separate shell host, so a backend restart or a server-only deploy no longer ends them. See [the reliability setup](docs/termux-reliability.md) and [the final edge-case audit](docs/termux-edge-case-audit.md) for the scenario matrix, boot and battery setup, commands, and verified limitations.

## Protected server activity logs

The authenticated **Logs** tab shows recent HTTP activity, file-search terms, Agent request starts/completions, chat join/leave/message counts, and tails from the existing supervisor, Cloudflare Tunnel, Local AI, Direct Hosting proxy, and DNS updater logs. Search terms and client IP addresses are retained. Prompts, chat message bodies, document contents, passwords, and API credentials are not written to the new audit log. The existing server uses one shared password, so an IP address is only a connection clue; Cloudflare Tunnel visitors may share a source address. Events are written by a background writer about once a second, so a request never waits on the disk; a hard kill or power loss can lose at most the last second of events.

Structured activity is stored privately outside `shared/` at `~/.local/state/myforever/activity.log`, with 2 MiB rotation and five backups (maximum about 12 MiB). The viewer is protected by the existing server authentication. It shows up to 500 recent events and up to 60 lines for each known component log. It does not collect Android system logs or unrelated Termux shell history.


## Local AI platform additions

The Agent model manager includes the existing Qwen2.5 0.5B Instruct Q4_K_M model and an optional **Qwen3.5 0.8B Q4_0** registry entry. The latter is listed as a 563,036,064-byte model from the ggml-org Hugging Face GGUF repository, with the published SHA-256 recorded for download verification. It is not downloaded automatically. Download it only from the Agent model manager after reviewing its size and license. The runtime has not been smoke-tested against this model on this device, so do not treat it as verified until an actual model load and inference succeeds. Model switching unloads the previous model first and keeps the loopback inference endpoint private. The existing 1,200 MiB available-memory guard still applies.

A private SQLite database is created at `~/.local/share/myforever/platform.sqlite3`, outside the public Shared directory. It stores conversations, messages, index metadata, and text chunks. The browser creates a random owner identifier to keep conversation lists separate in the shared-password deployment. Protect browser storage and the existing server password; users with access to the same browser profile can access its chat history.

The **Health Endpoint** tab uses authenticated `/api/health` data. It samples CPU, `/proc/meminfo`, server RSS, storage, SQLite, model/runtime state, local index progress, Cloudflare readiness (when its local readiness endpoint is available), direct proxy state, and recent sanitized errors. Some Android/Termux metrics may be unavailable; the dashboard labels them accordingly. It polls every four seconds only while that tab is open.

The **Agentic Chat** tab adds saved conversations, rename/delete, provider selection, and file attachments from Shared or the device. A device attachment is uploaded to the existing Shared directory through the existing authenticated upload API. OpenRouter requests send the conversation and explicitly attached files to the selected external provider. Local AI does not use remote fallback. Local RAG retrieves a small number of matching chunks from files explicitly selected in the **Refresh index** dialog; PDFs require extractable text, and scanned PDF OCR is not added. Retrieval uses bounded SQLite-backed lexical matching, not embeddings.

Database initialization is included in server startup and is safe to repeat. Existing local/Python server, Cloudflare Tunnel, DNS, authentication, and direct-hosting configurations are not changed by these UI/API additions. The added endpoints still use the existing server authentication. The existing server process must be restarted through its usual startup process before it serves the new routes and UI.

## Optional: Hosting trusted OCI images on this device

The authenticated **Host** page at `/host` is served as a separate document from the home application and uses Termux PRoot-Distro to pull and run ARM64-compatible OCI images locally. It supports multiple concurrent deployments, each with its own stable deployment ID, reserved loopback host port, runtime process, logs, and `/hosted/<id>/` route. Ports are selected from 20000–29999 after checking persisted assignments, reserved YouNode services, and current listeners. Available RAM and storage warnings are advisory; device resources still limit practical capacity. The deployment uses the local SQLite database and keeps app logs/configuration in private Termux storage. The `nginx:alpine` deployment, local proxy, stop/restart, and delete path were exercised on a test tablet (Android 16, ARM64).

This is not Docker-equivalent isolation: PRoot shares the host kernel/network namespace and has no CPU/RAM cgroups. OCI image ports may be directly reachable to LAN clients; source-based Node.js apps bind their assigned host ports to loopback. Only deploy trusted images; do not use it for untrusted or multi-tenant workloads. Publishing an app bypasses the YouNode password for that specific path. Existing Cloudflare Tunnel/DNS were not changed and external reachability was not verified. See [the hosting platform guide](docs/hosting-platform.md) and [execution-engine details](execution_engine/README.md).
