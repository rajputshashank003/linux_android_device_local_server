import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { DialogProvider } from '../../components/Dialog/DialogContext';
import { agentApi, type LocalStatus } from '../../utils/api_request/agent';
import useLocalModel from './useLocalModel';

vi.mock('../../utils/api_request/agent', () => ({
	agentApi: { localStatus: vi.fn(), localLogs: vi.fn(), localAction: vi.fn() },
}));

const RUNNING: LocalStatus = { download: { running: true, received: 10, total: 100, model: 'm' } };
const wrapper = ({ children }: { children: ReactNode }) => <DialogProvider>{children}</DialogProvider>;

function useHarness(initial: LocalStatus) {
	const [local, setLocal] = useState<LocalStatus | null>(initial);
	return { local, model: useLocalModel('m', [], local, setLocal) };
}

describe('useLocalModel download polling', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.useFakeTimers();
	});
	afterEach(() => vi.useRealTimers());

	it('keeps polling download progress after a transient status failure', async () => {
		vi.mocked(agentApi.localStatus)
			.mockRejectedValueOnce(new Error('Network request failed.'))
			.mockResolvedValueOnce({ download: { running: true, received: 60, total: 100, model: 'm' } })
			.mockResolvedValue({ download: { running: false, done: true, model: 'm' } });
		const { result } = renderHook(() => useHarness(RUNNING), { wrapper });
		await act(async () => {
			await vi.advanceTimersByTimeAsync(1300);
		});
		expect(agentApi.localStatus).toHaveBeenCalledTimes(1);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(1300);
		});
		expect(agentApi.localStatus).toHaveBeenCalledTimes(2);
		expect(result.current.local?.download?.received).toBe(60);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(1300);
		});
		expect(result.current.local?.download?.done).toBe(true);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(5000);
		});
		expect(agentApi.localStatus).toHaveBeenCalledTimes(3);
	});
});
