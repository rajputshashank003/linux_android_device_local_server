# @clipboard: clipboard context in agent chats

Type `@` in the composer of **Agentic** (`/agentic`) or of the **Agent** tool (Tools → Agent) to add clipboard entries as context for one question.

## Using it
1. Type `@`. A menu lists:
   - **Clipboard**: every entry;
   - **Clipboard · Pinned**;
   - **Clipboard · Unsorted**: entries not in any folder;
   - **Clipboard · *Folder*** for each clipboard folder.

   Keep typing to filter, for example `@work`.
2. Choose with a tap, or with ↑/↓ and Enter or Tab. Esc closes the menu. The source shows as a chip above the text, and the `@word` you typed is removed from the message.
3. Send as usual. Up to three sources per message; remove one with its ×.

The answer lists the clipboard entries it used, for example `Clipboard: Deploy notes`.

### Local model vs OpenRouter
- **Local model:** the clipboard text never leaves the device. There is no extra step.
- **OpenRouter:** before anything is sent, a dialog lists the titles of the best matching entries and how many secret-looking values will be hidden. Choose **Send** or **Cancel**. Cancel keeps your message and chips.

  Text that looks like a secret is replaced with `[secret hidden]` before it leaves the device. That covers `password=…`, `token: …`, API keys such as `sk-…`, `ghp_…` and `AKIA…`, bearer and basic credentials, passwords in URLs, private keys, and long random strings. The model is told not to guess hidden values. Masking is pattern-based, so don't rely on it for secrets in unusual formats.

## How it works
Mentions are structured data, not text. The browser sends `mentions: [{source:"clipboard", scope:"all"|"pinned"|"unfiled"|"folder", folderId?}]` with the question. The server never looks for `@` in the message, so typed text cannot pull in data the user did not pick.

There is no separate index: entries are ranked when the question is sent, so the result always reflects the current clipboard.

1. **Ranking (`app_db.clipboard_candidates`):** each search term (two or more letters or digits from the question) scores 4 if it appears in the entry's title. Each occurrence in the first 200,000 characters of the text scores 1, up to 5 per term. Pinned entries get 2 extra points, and newer entries win ties. Entries that match no term are left out. A question with no usable terms (for example "summarise this") takes pinned entries first, then the newest.
2. **Context (`context_mentions.build_context`):**
   - The 20 best entries per mention are merged and de-duplicated.
   - Each entry gets an excerpt that starts near its first match, within the character budget.
   - Every block is labelled `CLIPBOARD #id | title | folder | pinned | saved date` and marked as untrusted text, not instructions.
   - Entries that don't fit are skipped, and the answer's `context.limited` is set.
3. **Budget:**
   - OpenRouter: all 14,000 context characters with no files selected; with selected files, the clipboard gets 7,000 and files the rest.
   - Local model: the clipboard goes first and gets up to 60% of what remains after the question and history (about 4,600 characters in total), so attached documents can't push it out.
4. **Answers:** the response has `sources` entries `{kind:"clipboard", id, name, folder}` and a `context` summary `{matched, used, masked, limited}`, which never contains text. The Agentic chat stores the mentions with the user message and the summary with the answer.

### API
| Endpoint | Change |
|---|---|
| `POST /api/agentic/ask`, `POST /api/agent/ask`, `POST /api/local-ai/chat` | Optional `mentions` (at most 3). Invalid mentions return 400 before any model call. |
| `POST /api/context/preview` `{mentions, question}` | `{items:[{id,title,folder,pinned,secrets}], matched}`: up to 12 entry titles (secret-looking titles masked), never entry text. Same authentication and same-origin check as other writes. |

Logs record only how many mentions were used, never clipboard text.

## Limits
- Up to 3 mentions per message, 20 candidate entries per mention, 12 titles in the preview.
- Only the first 200,000 characters of an entry are searched and quoted; a match later in a huge entry is not found. The Clipboard page search still covers the whole text.
- Matching is by words, not meaning: "car" does not find "vehicle".
- The local model's small context fits only one or two longer entries; ask about specific entries or narrow to a folder.

## Tests
- `python3 -m unittest tests.test_context_mentions`: validation, ranking, scopes, huge entries, context labelling and budget, secret masking, preview privacy, both prompt builders, and the HTTP routes (same-origin check, validation before inference).
- Client: `client/src/utils/mentions.test.ts`; mention flows in `screens/AgenticChat/AgenticChat.test.tsx` and `screens/Agent/Agent.test.tsx` (keyboard selection, cloud preview Send/Cancel, local provider without a preview).
