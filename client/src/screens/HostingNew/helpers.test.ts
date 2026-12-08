import { describe, expect, it } from 'vitest';
import { buildPayload, envToObject, initialValues, parseCommand, validate, type FormValues } from './helpers';

const values = (patch: Partial<FormValues>): FormValues => ({ ...initialValues(), ...patch });

describe('HostingNew helpers', () => {
	it('infers the name from the image when the name is blank (bug 1)', () => {
		expect(buildPayload(values({ image: 'ghcr.io/acme/web-app:1.2@sha256:' + 'a'.repeat(64) })).name).toBe('web-app');
		expect(buildPayload(values({ image: 'nginx:alpine', name: '  ' })).name).toBe('nginx');
	});

	it('infers the name from the repository for Node.js source', () => {
		expect(buildPayload(values({ kind: 'node-source', owner: 'me', repository: 'sum-server' })).name).toBe('sum-server');
	});

	it('defaults a blank Node.js port to 8080 and keeps the health path (bug 2)', () => {
		const payload = buildPayload(values({ kind: 'node-source', owner: 'me', repository: 'api', port: '', healthPath: '/healthz' }));
		expect(payload.containerPort).toBe(8080);
		expect(payload.healthPath).toBe('/healthz');
		expect(payload).not.toHaveProperty('image');
		expect(payload).not.toHaveProperty('command');
	});

	it('sends null containerPort for OCI auto-detect', () => {
		expect(buildPayload(values({ image: 'nginx' })).containerPort).toBeNull();
	});

	it('rejects privileged ports for Node.js but not for OCI', () => {
		expect(validate(values({ kind: 'node-source', owner: 'me', repository: 'api', port: '80' })).port).toMatch(/1024/);
		expect(validate(values({ image: 'nginx', port: '80' })).port).toBeUndefined();
	});

	it('validates command JSON', () => {
		expect(parseCommand('').command).toEqual([]);
		expect(parseCommand('["node","a.js"]').command).toEqual(['node', 'a.js']);
		expect(parseCommand('node a.js').error).toMatch(/not valid JSON/);
		expect(parseCommand('[1]').error).toMatch(/array of strings/);
	});

	it('serializes env rows and flags bad or duplicate keys', () => {
		const env = [
			{ id: 1, key: 'A', value: '1' },
			{ id: 2, key: '', value: '' },
			{ id: 3, key: 'B', value: 'x=y' },
		];
		expect(envToObject(env)).toEqual({ A: '1', B: 'x=y' });
		const errors = validate(
			values({
				image: 'nginx',
				env: [
					{ id: 1, key: 'A', value: '1' },
					{ id: 2, key: 'A', value: '2' },
					{ id: 3, key: '1X', value: '' },
				],
			}),
		);
		expect(errors['env.2']).toMatch(/twice/);
		expect(errors['env.3']).toBe('Use letters, digits and _ (not starting with a digit).');
	});

	it('requires a valid image and health path', () => {
		const errors = validate(values({ image: '', healthPath: 'health' }));
		expect(errors.image).toBe('Enter an image reference, for example nginx:alpine.');
		expect(errors.healthPath).toBe('Health path must be a URL path beginning with /, without spaces.');
	});
});
