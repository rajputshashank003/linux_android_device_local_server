import { StrictMode, useEffect } from 'react';
import { act, render, screen } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ToolHost from './ToolHost';

const mounts = { count: 0 };

function Screen(): React.JSX.Element {
	useEffect(() => {
		mounts.count += 1;
	}, []);
	return <h1>Embedded screen</h1>;
}

const routes = <Route path='/tool' element={<Screen />} />;

const renderHost = (strict: boolean) => {
	const host = <ToolHost initialPath='/tool' fallbackPath='/tool' routes={routes} onPathChange={vi.fn()} />;
	return render(strict ? <StrictMode>{host}</StrictMode> : host);
};

const flushTimers = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)));

describe('ToolHost', () => {
	afterEach(() => {
		mounts.count = 0;
	});

	it('mounts the embedded screen once under StrictMode (no second detached copy)', async () => {
		renderHost(true);
		await screen.findByRole('heading', { name: 'Embedded screen' });
		await flushTimers();
		expect(mounts.count).toBe(1);
		expect(document.querySelectorAll('.tool-host-root')).toHaveLength(1);
		expect(screen.getByRole('heading', { name: 'Embedded screen' })).toBeInTheDocument();
	});

	it('unmounts the embedded root when the host goes away', async () => {
		const { unmount } = renderHost(false);
		await screen.findByRole('heading', { name: 'Embedded screen' });
		unmount();
		await flushTimers();
		expect(document.querySelector('.tool-host-root')).toBeNull();
		expect(screen.queryByRole('heading', { name: 'Embedded screen' })).not.toBeInTheDocument();
	});
});
