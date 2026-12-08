/** Short single-line text for a table cell; objects become compact JSON. */
export function cellText(value: unknown, max = 120): string {
	if (value === null || value === undefined) return '';
	const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Pretty JSON for the record detail view, tolerant of strings that hold JSON. */
export function prettyValue(value: unknown): string {
	if (typeof value === 'string') {
		const trimmed = value.trim();
		if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
			try {
				return JSON.stringify(JSON.parse(trimmed), null, 2);
			} catch {
				return value;
			}
		}
		return value;
	}
	return value === undefined ? '' : JSON.stringify(value, null, 2);
}

export function nextSort(
	current: { sort: string; direction: 'asc' | 'desc' },
	column: string,
): { sort: string; direction: 'asc' | 'desc' } {
	if (current.sort !== column) return { sort: column, direction: 'asc' };
	return { sort: column, direction: current.direction === 'asc' ? 'desc' : 'asc' };
}
