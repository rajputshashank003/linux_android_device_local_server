import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { promptLocalModel } from './ModelToast';
import { toast } from 'react-hot-toast';

vi.mock('react-hot-toast', () => ({ toast: { custom: vi.fn(), dismiss: vi.fn() } }));

describe('promptLocalModel', () => {
	it('does not offer a load action when the installed model needs a newer runtime', () => {
		const activate = vi.fn();
		const model = {
			id: 'lfm3-17b-qad-q4_0',
			label: 'LFM3 1.7B',
			provider: 'local' as const,
			installed: true,
			minimumRuntimeBuild: 11960,
			runtimeCompatible: false,
			runtimeMessage: 'LFM3 needs llama.cpp build b11960 or newer; detected b9590.',
		};
		const message = promptLocalModel(model, { models: [model] }, { activate, download: vi.fn() });
		expect(message).toContain('detected b9590');
		const [renderToast] = vi.mocked(toast.custom).mock.calls.at(-1) ?? [];
		if (typeof renderToast !== 'function') throw new Error('Expected custom toast renderer');
		render(renderToast({ id: 'toast-test' } as never));
		expect(screen.queryByRole('button', { name: 'Load model' })).not.toBeInTheDocument();
		expect(activate).not.toHaveBeenCalled();
	});
});
