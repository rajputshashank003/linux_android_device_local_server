import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY, ThemeProvider, useTheme } from './ThemeContext';

let listeners: Array<(event: MediaQueryListEvent) => void> = [];
function stubSystemDark(matches: boolean) {
	listeners = [];
	vi.stubGlobal(
		'matchMedia',
		vi.fn(() => ({
			matches,
			addEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) => listeners.push(fn),
			removeEventListener: vi.fn(),
		})),
	);
}
function Probe() {
	const { preference, isDark, toggleTheme } = useTheme();
	return <button type='button' onClick={toggleTheme}>{`${preference}:${isDark ? 'dark' : 'light'}`}</button>;
}

describe('ThemeProvider', () => {
	beforeEach(() => window.localStorage.clear());
	afterEach(() => vi.unstubAllGlobals());

	it('does not write a preference on mount (legacy parity)', () => {
		stubSystemDark(false);
		render(
			<ThemeProvider>
				<Probe />
			</ThemeProvider>,
		);
		expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
		expect(document.documentElement.dataset.theme).toBe('light');
	});

	it('flips the resolved theme: system + dark OS goes to light in one click', () => {
		stubSystemDark(true);
		render(
			<ThemeProvider>
				<Probe />
			</ThemeProvider>,
		);
		expect(screen.getByRole('button')).toHaveTextContent('system:dark');
		fireEvent.click(screen.getByRole('button'));
		expect(screen.getByRole('button')).toHaveTextContent('light:light');
		expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
		expect(document.documentElement.dataset.theme).toBe('light');
	});

	it('reads a saved preference and follows OS changes only while on system', () => {
		stubSystemDark(false);
		window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
		render(
			<ThemeProvider>
				<Probe />
			</ThemeProvider>,
		);
		expect(screen.getByRole('button')).toHaveTextContent('dark:dark');
		window.localStorage.clear();
		stubSystemDark(false);
		render(
			<ThemeProvider>
				<Probe />
			</ThemeProvider>,
		);
		act(() => listeners.forEach((fn) => fn({ matches: true } as MediaQueryListEvent)));
		expect(screen.getAllByRole('button')[1]).toHaveTextContent('system:dark');
	});

	it('ignores an invalid saved value', () => {
		stubSystemDark(false);
		window.localStorage.setItem(THEME_STORAGE_KEY, 'neon');
		render(
			<ThemeProvider>
				<Probe />
			</ThemeProvider>,
		);
		expect(screen.getByRole('button')).toHaveTextContent('system:light');
	});

	it('falls back to the legacy addListener API instead of crashing (old Safari / WebView)', () => {
		const legacy: Array<(event: MediaQueryListEvent) => void> = [];
		vi.stubGlobal(
			'matchMedia',
			vi.fn(() => ({
				matches: false,
				addListener: (fn: (event: MediaQueryListEvent) => void) => legacy.push(fn),
				removeListener: vi.fn(),
			})),
		);
		render(
			<ThemeProvider>
				<Probe />
			</ThemeProvider>,
		);
		act(() => legacy.forEach((fn) => fn({ matches: true } as MediaQueryListEvent)));
		expect(screen.getByRole('button')).toHaveTextContent('system:dark');
	});

	it('follows a theme saved in another tab', () => {
		stubSystemDark(false);
		render(
			<ThemeProvider>
				<Probe />
			</ThemeProvider>,
		);
		expect(screen.getByRole('button')).toHaveTextContent('system:light');
		window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
		act(() => {
			window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' }));
		});
		expect(screen.getByRole('button')).toHaveTextContent('dark:dark');
		expect(document.documentElement.dataset.theme).toBe('dark');
	});
});
