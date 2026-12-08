/** localStorage keys shared with the legacy ui.html so preferences carry over between interfaces. */
export const STORAGE_KEYS = {
	agentProvider: 'myforever-agent-provider',
	agentModelSelection: 'myforever-agent-model-selection',
	agenticProvider: 'myforever-agentic-provider',
	conversationOwner: 'myforever-conversation-owner',
} as const;

export function readStorage(key: string, fallback = ''): string {
	try {
		return window.localStorage.getItem(key) ?? fallback;
	} catch {
		return fallback;
	}
}
export function writeStorage(key: string, value: string): void {
	try {
		window.localStorage.setItem(key, value);
	} catch {
		/* storage is optional in private browsing */
	}
}
export function removeStorage(key: string): void {
	try {
		window.localStorage.removeItem(key);
	} catch {
		/* storage is optional in private browsing */
	}
}
/** Returns the first key's value that is one of `allowed`, else `fallback`. */
export function readChoice<T extends string>(keys: string[], allowed: readonly T[], fallback: T): T {
	for (const key of keys) {
		const value = readStorage(key) as T;
		if (allowed.includes(value)) return value;
	}
	return fallback;
}
