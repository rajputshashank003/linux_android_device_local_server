# Smart clipboard

The Clipboard tab of the workspace (`/admin?section=clipboard`) is a shared clipboard plus a small library: every signed-in device sees the same current text, and saved entries can be searched, pinned, titled and filed into folders. Everything is stored in the private SQLite database (`app_db.py`), so it survives page reloads and server restarts.

## What you can do

- **Share text.** Type or paste in the editor and press **Save** (or Ctrl/⌘+Enter). The newest saved entry is the *current* clipboard that every device loads. **Clear** empties the text box without saving, so you can paste something new.
- **All history.** Every saved entry stays in All history, whether or not it is pinned or in a folder. Sort newest or oldest first.
- **Pinned.** Pin important entries. Pinned entries come first in every view (All history, Pinned and their folder).
- **Folders.** Create, rename and delete folders (for example Products, Projects, Work, Personal, Ideas). An entry is in at most one folder; move it to another folder or remove it from its folder at any time. Folder counts are shown in the navigation. **Deleting a folder never deletes its entries**: they move to Unfiled and stay in All history.
- **Titles.** Give an entry a custom title. Without one, a default title is generated from the text (a link's host and path, otherwise the first non-empty line). Titles never change the clipboard text.
- **Search.** Search runs on the server across the full text (not only the preview), custom and default titles, and folder names. It is case-insensitive (Unicode-aware) and matches parts of words. Matches are highlighted; when the match is far into a long entry, the preview starts near it.
- **Bulk actions.** Choose **Select**, tick entries (or select all visible), then move, pin, unpin or delete them together from the bar at the bottom.
- **Delete.** Deleting a single loose entry is immediate; deleting an entry that is pinned, filed or titled, or deleting several at once, asks for confirmation first.
- **Clear unsorted.** Removes history entries that are not pinned, not in a folder and have no custom title. Organized entries are kept.

## Retention

The server keeps the newest 100 *never-organized* entries (`MAX_CLIPBOARD_HISTORY`). An entry that has ever been pinned, titled or filed (`organized_at` is set) is never removed automatically, only by an explicit delete. This is what guarantees that unpinning an entry or deleting its folder can't make it disappear later.

## Architecture

- **Storage (`app_db.py`).** `clipboard_items` holds the text and organization; `clipboard_folders` holds folders. Functions: `clipboard_save`, `clipboard_current`, `clipboard_list` (view, search, sort, counts, folders), `clipboard_item`, `clipboard_update` (title, pinned, folder), `clipboard_bulk`, `clipboard_delete`, `clipboard_clear`, `clipboard_folders`, `clipboard_folder_create`, `clipboard_folder_rename`, `clipboard_folder_delete`, `clipboard_auto_title`. Each write is one SQLite transaction. Errors are `ValueError` (invalid input), `ClipboardNotFound` (missing entry or folder) and `ClipboardConflict` (duplicate folder name, folder limit).
- **HTTP (`server.py`).** `clipboard_get`, `clipboard_put`, `clipboard_delete` and `clipboard_organize` map these to the routes below. All routes need authentication; mutations need a same-origin request. `/api/capabilities` reports `clipboardOrganize: true`.
- **React client.** `client/src/utils/api_request/clipboard.ts` is the typed API client. `screens/Workspace/hooks/useClipboard.ts` drives the editor (polling every 2.5 s that never overwrites unsaved or focused text). `screens/Workspace/hooks/useClipboardLibrary.ts` holds the library state (view, search, sort, selection, actions with optimistic updates). `hooks/useSelection.ts` tracks bulk selection. Components live in `screens/Workspace/components/Clipboard/`: `ClipboardSection` (editor plus library), `ClipboardEditor`, `ClipboardLibrary`, `ClipboardFolders` (rail on desktop, scrollable chips under 720 px), `ClipboardToolbar` (search, sort, select), `ClipboardEntryCard` (inline title editing), `ClipboardMenu` (keyboard-operable menu with a Move to… submenu), `ClipboardBulkBar` (sticky) and `Highlight`; styles in `Clipboard.css` use design tokens only, so light and dark themes both work. Shared helpers are in `screens/Workspace/helpers/clipboard.ts`. The editor and the library each poll every 2.5 s while the tab is visible; pin, title and move changes are applied optimistically and rolled back with an error message if the server rejects them. If the open folder is deleted on another device, the library falls back to All history.
- **Classic UI.** `ui.html` still uses `GET`/`PUT /api/clipboard` only and keeps working unchanged.

## API

| Method and path | Purpose |
|---|---|
| `GET /api/clipboard` | Current text `{id, text, updated}`. |
| `PUT /api/clipboard` `{text}` | Save up to 10 MiB of UTF-8 text. Saving the same text as the current entry refreshes its time instead of duplicating it. |
| `GET /api/clipboard/history?q=&view=&folder=&sort=&limit=` | Entries for a view. `view` is `all` (default), `pinned`, `unfiled` or `folder` (with `folder=<id>`); `sort` is `newest` (default) or `oldest`; `limit` ≤ 1000. Returns `{items, more, folders, counts:{all,pinned,unfiled}, current, maxBytes, maxItems}`. Items carry `title`, `autoTitle`, `preview`, `previewStart`, `truncated`, `size`, `lines`, `created`, `updated`, `pinned`, `folderId`, `folderName` and, when searching, `match:{title,content,folder}`. 400 for invalid parameters, 404 for a missing folder. |
| `GET /api/clipboard/history/<id>` | Full entry including text. |
| `PUT /api/clipboard/history/<id>` `{title?, pinned?, folderId?}` | Change organization. `title: ''` restores the default title; `folderId: null` removes it from its folder. Other fields are rejected (400). |
| `POST /api/clipboard/history/bulk` `{ids, action, folderId?}` | `action` is `move`, `pin`, `unpin` or `delete`; at most 500 ids. Returns `{updated, missing}`; ids deleted meanwhile are counted as missing. |
| `DELETE /api/clipboard/history/<id>` | Delete one entry. |
| `DELETE /api/clipboard/history[?scope=all]` | Clear unsorted entries (default) or everything (`scope=all`, not offered in the UI). |
| `GET /api/clipboard/folders` | `{folders:[{id,name,count,created}], maxFolders}`. |
| `POST /api/clipboard/folders` `{name}` | Create (201). 409 for a duplicate name (case-insensitive) or the folder limit. |
| `PUT /api/clipboard/folders/<id>` `{name}` | Rename. |
| `DELETE /api/clipboard/folders/<id>` | Delete the folder only; returns `{deleted, released}` where `released` entries moved to Unfiled. |

Limits: title ≤ 120 characters, folder name ≤ 60, 100 folders, search text ≤ 200 characters. Whitespace in titles and folder names is collapsed.

## Database schema and migration (v4 → v5)

`app_db.init()` upgrades the schema on start. Version 5 is additive and runs in one `BEGIN IMMEDIATE` transaction that re-checks the version inside the write lock, so two processes starting together cannot both migrate and a failure leaves the database at v4 unchanged:

- New table `clipboard_folders(id, name, created_at, updated_at)` with a unique case-insensitive index on `name`.
- New `clipboard_items` columns: `title TEXT NOT NULL DEFAULT ''`, `pinned_at REAL`, `folder_id INTEGER REFERENCES clipboard_folders(id) ON DELETE SET NULL`, `updated_at REAL` (backfilled from `created_at`) and `organized_at REAL`. Indexes on `folder_id` and `pinned_at`.

Existing entries keep their text, size and time; they start untitled, unpinned and unfiled. Because an entry has a single `folder_id`, there are no duplicate memberships or join-table orphans, and the foreign key with `ON DELETE SET NULL` (foreign keys are on for every connection) means a deleted folder can't leave dangling references. Before upgrading a live server, take an online SQLite backup as described in `skills/DATABASE.md`. A server older than this version refuses to open a v5 database, so roll back code and database together.

## Using the clipboard in agent chats

Type `@` in Agentic or the Agent tool to add clipboard entries as context for a question. See [clipboard mentions](clipboard-mentions.md).

## Design decisions

- **One folder per entry.** Moving is simple and predictable, and counts add up. Pinning is separate from folders, so an entry can be pinned and filed at once.
- **Server-side search.** Entries can be up to 10 MiB and previews hold only 280 characters, so searching on the server is the only way to find text anywhere in an entry. SQLite's `lower()` only folds ASCII, so the connection registers a Python `casefold` function.
- **Organization never edits text.** `clipboard_update` only accepts `title`, `pinned` and `folderId`.
- **Current clipboard stays "newest saved".** Pinning, titling or moving does not change which entry every device loads.

## Testing

- Backend: `python3 -m unittest tests.test_clipboard tests.test_smart_clipboard` covers folders, moves, pins, titles, default titles, search (content beyond the preview, Unicode, SQL special characters), bulk actions and validation, retention of organized entries, clearing, concurrent updates, persistence, the v4→v5 migration (data preserved, idempotent, rollback on failure) and the HTTP routes (authentication, cross-origin rejection, status codes).
- Frontend: Vitest tests next to the clipboard hooks and components (`client/src/screens/Workspace/…`); run `npx vitest run` in `client/`.

## Known limitations

- Entries are shared by everyone who can sign in; there are no per-user folders (MyForever has a single admin account).
- An entry belongs to one folder at a time.
- Search scans the stored text on every request. That is fast for hundreds of entries but is not a full-text index; very large libraries of multi-megabyte entries will search more slowly.
- Organized entries are not limited in number; delete entries you no longer need.
- The server's Unicode case folding is broader than the browser's, so a few matches (for example `SS` finding `ß`) are found but not highlighted.
- Playwright e2e covers pin, move to a new folder, folder filter and search. It has been run with a locally installed Chrome; Termux/Android devices were not tested.
