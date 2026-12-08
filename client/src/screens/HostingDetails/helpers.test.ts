import { describe, expect, it } from 'vitest';
import { jobSteps, logFileName } from './helpers';

const ID = 'e'.repeat(32);

describe('HostingDetails helpers', () => {
	it('derives job progress steps', () => {
		const steps = jobSteps({ id: ID, status: 'pulling', job: { progress: 'image-ready' } });
		expect(steps.map((step) => step.state)).toEqual(['done', 'done', 'current', 'pending', 'pending']);
	});

	it('marks the failed step', () => {
		const steps = jobSteps({ id: ID, status: 'failed', job: { status: 'failed', progress: 'failed' } });
		expect(steps[0].state).toBe('failed');
	});

	it('returns no steps for a settled app without a job', () => {
		expect(jobSteps({ id: ID, status: 'running', running: true })).toEqual([]);
		expect(jobSteps({ id: ID, status: 'stopped' })).toEqual([]);
	});

	it('uses Node.js labels for source deployments', () => {
		expect(jobSteps({ id: ID, deploymentType: 'node-source', status: 'queued' })[1].label).toBe('Cloning source');
	});

	it('builds a safe log file name', () => {
		expect(logFileName({ id: ID, name: 'My App/../x' })).toBe('My-App-..-x.log');
		expect(logFileName({ id: ID })).toBe(`${ID}.log`);
	});
});
