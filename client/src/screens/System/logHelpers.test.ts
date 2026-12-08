import { describe, expect, it } from 'vitest';
import { buildLogRows, filterLogRows } from './logHelpers';
import type { LogsResponse } from '../../utils/api_request/logs';

const event = (time: string, name: string) => ({ time, event: name, client_ip: '10.0.0.2' });

describe('buildLogRows', () => {
	it('keeps row ids stable when new events push older ones along the window', () => {
		const first: LogsResponse = {
			events: [event('t1', 'http.request'), event('t2', 'http.request')],
			components: [{ source: 'server', lines: [{ line: 'started' }, { line: 'ready' }] }],
		};
		const second: LogsResponse = {
			events: [event('t2', 'http.request'), event('t3', 'http.request')],
			components: [{ source: 'server', lines: [{ line: 'ready' }, { line: 'served' }] }],
		};
		const hidden = new Set(buildLogRows(first).map((row) => row.id));
		const visible = filterLogRows(buildLogRows(second), { level: 'all', source: 'all', query: '', hidden });
		expect(visible.map((row) => row.text)).toEqual(['http.request · 10.0.0.2', 'served']);
	});

	it('gives identical rows distinct ids', () => {
		const rows = buildLogRows({ components: [{ source: 'server', lines: [{ line: 'tick' }, { line: 'tick' }] }] });
		expect(new Set(rows.map((row) => row.id)).size).toBe(2);
	});
});
