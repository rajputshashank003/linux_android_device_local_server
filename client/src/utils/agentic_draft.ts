/**
 * Hands a prompt typed elsewhere (the Home "Ask" bar) to Agentic Chat's composer. It travels in sessionStorage, not
 * the URL, so prompts never land in server logs, browser history or a shared link; Agentic takes it once and clears it.
 * It is only a draft: nothing is sent until the user presses Send there.
 */
export const AGENTIC_DRAFT_KEY = 'myforever-agentic-draft';

export function stash_agentic_draft(text: string): void {
	try {
		window.sessionStorage.setItem(AGENTIC_DRAFT_KEY, text);
	} catch {
		/* storage is optional in private browsing */
	}
}

/** Returns the waiting draft (or '') and removes it, so a reload does not bring it back. */
export function take_agentic_draft(): string {
	try {
		const text = window.sessionStorage.getItem(AGENTIC_DRAFT_KEY) ?? '';
		window.sessionStorage.removeItem(AGENTIC_DRAFT_KEY);
		return text;
	} catch {
		return '';
	}
}
