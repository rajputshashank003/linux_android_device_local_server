import { describe, expect, it } from 'vitest';
import {
	buildModels,
	describeDiagnostics,
	downloadPercent,
	modelReadiness,
	optimizationSummary,
	parseSelection,
	pickModel,
} from './helpers';

const config = { models: [{ id: 'r1', label: 'Remote 1' }] };
const local = {
	models: [
		{ id: 'l1', name: 'Local 1', installed: true },
		{ id: 'l2', name: 'Local 2' },
	],
	activeModel: 'l1',
	inferenceReady: true,
};

describe('Agent helpers', () => {
	it('combines both providers regardless of which list is missing', () => {
		expect(buildModels(config, null).map((m) => m.id)).toEqual(['r1']);
		expect(buildModels(null, local).map((m) => m.id)).toEqual(['l1', 'l2']);
		expect(buildModels(config, local)).toHaveLength(3);
	});

	it('includes LFM3 from backend metadata and marks unsupported runtime as not loadable', () => {
		const lfm3 = {
			id: 'lfm3-17b-qad-q4_0',
			name: 'LFM3 1.7B',
			parameters: '1.73B',
			quantization: 'Q4_0 QAD',
			sizeLabel: '1.05 GB',
			architecture: 'Tri-hybrid',
			minimumRuntimeBuild: 11960,
			runtimeBuild: 9590,
			runtimeCompatible: false,
			runtimeMessage: 'LFM3 needs llama.cpp build b11960 or newer; detected b9590.',
		};
		const models = buildModels(null, { models: [lfm3] });
		expect(models).toHaveLength(1);
		expect(models[0]).toMatchObject({
			id: lfm3.id,
			label: lfm3.name,
			provider: 'local',
			minimumRuntimeBuild: 11960,
			runtimeBuild: 9590,
			runtimeCompatible: false,
		});
		expect(models[0].meta).toContain('Tri-hybrid');
		expect(modelReadiness(models[0], { models: [lfm3] })).toEqual({ state: 'unsupported-runtime', label: 'Runtime update required' });
	});

	it('parses saved selections, including legacy bare ids', () => {
		expect(parseSelection('local:l1')).toEqual({ provider: 'local', model: 'l1' });
		expect(parseSelection('openrouter:a:b')).toEqual({ provider: 'openrouter', model: 'a:b' });
		expect(parseSelection('bare')).toEqual({ provider: null, model: 'bare' });
	});

	it('only picks a model that belongs to the provider', () => {
		const models = buildModels(config, local);
		expect(pickModel('local', models, local, 'r1')).toBe('l1');
		expect(pickModel('openrouter', models, local, 'l2')).toBe('r1');
		expect(pickModel('local', models, local, 'l2')).toBe('l2');
		expect(pickModel('local', [], null)).toBe('');
	});

	it('derives readiness and download progress from backend state', () => {
		const models = buildModels(config, local);
		expect(modelReadiness(models[1], local).state).toBe('ready');
		expect(modelReadiness(models[2], local).state).toBe('not-installed');
		const downloading = { ...local, download: { running: true, received: 50, total: 200, model: 'l2' } };
		expect(downloadPercent(downloading, 'l2')).toBe(25);
		expect(downloadPercent(downloading, 'l1')).toBeNull();
		expect(modelReadiness(models[2], downloading).label).toBe('Downloading 25%');
	});

	it('describes diagnostics and optimization results', () => {
		expect(describeDiagnostics('Failed.', { availableMemoryMb: 10, estimatedMemoryMb: { low: 1, high: 2 } })).toBe(
			'Failed. Available RAM: 10 MiB. Estimated requirement: 1–2 MiB.',
		);
		expect(optimizationSummary({ noModelWasLoaded: true, availableMemoryChangeMb: -5 }).headline).toBe(
			'No model was loaded before optimization. Available RAM changed by -5 MiB.',
		);
	});
});
