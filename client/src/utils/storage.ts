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
