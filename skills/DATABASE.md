# Database

## Engine and location

SQLite is opened by app_db._connect(). Default path is ~/.local/share/myforever/platform.sqlite3; MYFOREVER_DB_PATH can override it. Resolved DB paths under public shared/ are rejected. The code attempts private directory/file permissions, enables WAL, foreign keys and a 5-second busy timeout. SQLite is embedded.

## Schema

app_db.init() uses PRAGMA user_version and creates/upgrades schema versions 1–5. A database newer than the source version raises an error. The v5 clipboard migration runs in one `BEGIN IMMEDIATE` transaction that re-checks the version, so concurrent starts are safe and a failure leaves v4 intact.

| Table | Purpose |
|---|---|
| conversations | Owner-scoped conversation, title/model and timestamps; owner/update index. |
| messages | Ordered user/assistant/tool messages with conversation FK cascade. |
| documents | Indexed Shared relative path, hash/size/mtime, extraction status/error and chunk count. |
| document_chunks | Ordered text/page chunks with document FK cascade and unique document/chunk index. |
| settings | Key/value and update time. |
| indexing_jobs | Persisted indexing progress/results; not a background queue daemon. |
| clipboard_items | Shared clipboard entries (v4): text, UTF-8 size, created time. v5 adds `title`, `pinned_at`, `folder_id` (FK, `ON DELETE SET NULL`), `updated_at`, `organized_at`. Newest 100 never-organized entries are kept. |
| clipboard_folders | Clipboard folders (v5): name (unique, case-insensitive), timestamps. Deleting a folder releases its entries. See [smart clipboard](../docs/smart-clipboard.md). |
| hosted_apps | Local-admin deployment metadata, image/source, runtime alias, host/container ports, public flag, environment key names, status, process identity, error and log path. Secret env values are stored in private runtime config, not ordinary metadata. |

Conversation owners are validated tokens. Hosting currently uses a single local owner constant, not multi-user accounts.

## Read-only explorer

db_explorer.py uses a SQLite read-only URI and query_only. It reports table counts and metadata and returns bounded pages. Dynamic identifiers are checked against schema metadata; search values are parameterized; sensitive columns/values are redacted. Do not add unrestricted SQL.

## Backup

Use SQLite's online backup mechanism or another SQLite-consistent method; copying only the live DB file may omit WAL state. Keep backups private and outside Git/Shared. Never reset/recreate user data as routine recovery. Tests normally use temporary DB paths.
