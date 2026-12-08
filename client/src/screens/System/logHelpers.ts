import type { LogEvent, LogsResponse } from '../../utils/api_request/logs';

export type LogLevel = 'error' | 'warn' | 'info' | 'debug';
export type LogRow = { id: string; level: LogLevel; time?: string; source: string; text: string };
export const LOG_LEVELS: LogLevel[] = ['error', 'warn', 'info', 'debug'];
export const MAX_RENDERED_ROWS = 1000;
export const ACTIVITY_SOURCE = 'activity';

function eventLevel(event: LogEvent): LogLevel {
	const details = event.details ?? {};
	const status = Number(details.http_status ?? details.status ?? 0);
	if (details.outcome === 'error' || status >= 500) return 'error';
	if (status >= 400) return 'warn';
	return 'info';
}

/** Guesses a level from free-form component log text. */
export function lineLevel(line: string): LogLevel {
	if (/\b(error|fatal|critical|exception|traceback|panic)\b/i.test(line)) return 'error';
	if (/\b(warn|warning)\b/i.test(line)) return 'warn';
	if (/\bdebug\b/i.test(line)) return 'debug';
	return 'info';
}

export function describeDetails(details: Record<string, unknown> = {}): string {
	return Object.entries(details)
		.map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
		.join(' ');
}

/**
 * Row ids must stay the same across refreshes (they key "Clear view"), so they come from the content plus an
 * occurrence counter for identical rows, never from the position in the window, which shifts as logs grow.
 */
function stableId(seen: Map<string, number>, key: string): string {
	const count = seen.get(key) ?? 0;
	seen.set(key, count + 1);
	return `${key}|${count}`;
}

/** Flattens activity events (chronological) and component tails into display rows. */
export function buildLogRows(data: LogsResponse | null): LogRow[] {
	if (!data) return [];
	const seen = new Map<string, number>();
	const rows: LogRow[] = (data.events ?? []).map((event) => {
		const details = describeDetails(event.details);
		const who = event.client_ip || 'server';
		return {
			id: stableId(seen, `e|${event.time ?? ''}|${event.event}|${who}|${details}`),
			level: eventLevel(event),
			time: event.time,
			source: ACTIVITY_SOURCE,
			text: `${event.event} · ${who}${details ? ` · ${details}` : ''}`,
		};
	});
	for (const component of data.components ?? []) {
		(component.lines ?? []).forEach((entry) => {
			rows.push({
				id: stableId(seen, `c|${component.source}|${entry.line}`),
				level: lineLevel(entry.line),
				source: component.source,
				text: entry.line,
			});
		});
	}
	return rows;
}

export function logSources(data: LogsResponse | null): string[] {
	if (!data) return [];
	return [...((data.events ?? []).length ? [ACTIVITY_SOURCE] : []), ...(data.components ?? []).map((item) => item.source)];
}

export type LogFilter = { level: LogLevel | 'all'; source: string; query: string; hidden: Set<string> };

export function filterLogRows(rows: LogRow[], filter: LogFilter): LogRow[] {
	const needle = filter.query.trim().toLowerCase();
	return rows.filter(
		(row) =>
			!filter.hidden.has(row.id) &&
			(filter.level === 'all' || row.level === filter.level) &&
			(filter.source === 'all' || row.source === filter.source) &&
			(!needle || row.text.toLowerCase().includes(needle) || row.source.toLowerCase().includes(needle)),
	);
}

/** Plain-text export used by "Download .log". */
export function rowsToLogFile(rows: LogRow[]): string {
	return rows.map((row) => `${row.time ?? '-'} [${row.level.toUpperCase()}] [${row.source}] ${row.text}`).join('\n') + '\n';
}

/** Builds rows for the Direct Hosting proxy / DNS log tails. */
export function linesToRows(source: string, lines: string[] = []): LogRow[] {
	return lines.map((line, index) => ({ id: `${source}|${index}|${line}`, level: lineLevel(line), source, text: line }));
}
