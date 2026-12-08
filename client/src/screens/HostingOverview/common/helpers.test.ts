import { describe, expect, it } from 'vitest';
import type { Deployment } from '../../../utils/api_request/hosting';
import { countByState, inferName, matchesQuery, publicUrl, statusLabel, statusTone } from './helpers';
import { enabledActions } from './actions';

const ID = 'b'.repeat(32);
const app = (patch: Partial<Deployment>): Deployment => ({ id: ID, ...patch });
const https = { protocol: 'https:', origin: 'https://admin.example.com' };

describe('hosting helpers', () => {
	it('never counts transitioning apps as stopped (bug 6)', () => {
		const counts = countByState([
			app({ status: 'running', running: true }),
			app({ status: 'queued' }),
			app({ status: 'pulling' }),
			app({ status: 'starting' }),
			app({ status: 'stopped' }),
			app({ status: 'failed' }),
		]);
		expect(counts).toEqual({ running: 1, transitioning: 3, stopped: 1, failed: 1 });
	});

	it('maps status to badge tones', () => {
		expect(statusTone(app({ status: 'running', running: true }))).toBe('success');
		expect(statusTone(app({ status: 'starting' }))).toBe('info live');
		expect(statusTone(app({ status: 'stopped' }))).toBe('plain');
		expect(statusTone(app({ status: 'failed' }))).toBe('danger');
		expect(statusLabel(app({ status: 'running', running: false }))).toBe('Not ready');
	});

	it('infers names like legacy inferredName', () => {
		expect(inferName('oci', 'ghcr.io/a/b:1', '')).toBe('b');
		expect(inferName('node-source', '', 'repo')).toBe('repo');
		expect(inferName('oci', '', '')).toBe('Hosted app');
	});

	it('validates public URLs like legacy publicUrl() (bug 6)', () => {
		const good = app({ public: true, publicUrl: `https://apps.example.com/hosted/${ID}/` });
		expect(publicUrl(good, https)).toBe(`https://apps.example.com/hosted/${ID}/`);
		expect(publicUrl(good, { protocol: 'http:', origin: 'http://admin.example.com' })).toBeNull();
		expect(publicUrl({ ...good, public: false }, https)).toBeNull();
		expect(publicUrl({ ...good, publicUrl: `https://admin.example.com/hosted/${ID}/` }, https)).toBeNull();
		expect(publicUrl({ ...good, publicUrl: 'https://apps.example.com/other/' }, https)).toBeNull();
		expect(publicUrl({ ...good, publicUrl: `https://u:p@apps.example.com/hosted/${ID}/` }, https)).toBeNull();
		expect(publicUrl({ ...good, publicUrl: `http://apps.example.com/hosted/${ID}/` }, https)).toBeNull();
	});

	it('enables actions by state (bug 5)', () => {
		expect(enabledActions(app({ status: 'running', running: true }), false)).toMatchObject({ start: false, stop: true, restart: true });
		expect(enabledActions(app({ status: 'stopped' }), false)).toMatchObject({ start: true, stop: false, restart: false, publish: false });
		expect(enabledActions(app({ status: 'pulling' }), false)).toMatchObject({ start: false, delete: false, redeploy: false });
		expect(enabledActions(app({ status: 'stopped' }), true).delete).toBe(false);
	});

	it('searches name, id and source', () => {
		const node = app({ name: 'Web', deploymentType: 'node-source', source: { owner: 'o', repository: 'shop', branch: 'main' } });
		expect(matchesQuery(node, 'shop')).toBe(true);
		expect(matchesQuery(node, 'web')).toBe(true);
		expect(matchesQuery(node, 'zzz')).toBe(false);
	});
});
