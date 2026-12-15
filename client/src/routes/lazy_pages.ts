import { lazy } from 'react';
import { is_lite } from '../utils/lite_mode';

/**
 * Pages loaded on demand, so opening Files does not download the terminal, agent and hosting code. Each one is
 * prefetched when its link is hovered or focused, and once the browser is idle (not in lite mode).
 */
const LOADERS = {
	home: () => import('../screens/Home/Home'),
	agentic: () => import('../screens/AgenticChat/AgenticChat'),
	terminal: () => import('../screens/DevTerminal/DevTerminal'),
	hostingOverview: () => import('../screens/HostingOverview/HostingOverview'),
	hostingNew: () => import('../screens/HostingNew/HostingNew'),
	hostingExisting: () => import('../screens/HostingExisting/HostingExisting'),
	hostingDetails: () => import('../screens/HostingDetails/HostingDetails'),
};

export const Home = lazy(LOADERS.home);
export const AgenticChat = lazy(LOADERS.agentic);
export const DevTerminal = lazy(LOADERS.terminal);
export const HostingOverview = lazy(LOADERS.hostingOverview);
export const HostingNew = lazy(LOADERS.hostingNew);
export const HostingExisting = lazy(LOADERS.hostingExisting);
export const HostingDetails = lazy(LOADERS.hostingDetails);

const started = new Set<keyof typeof LOADERS>();
const start = (key: keyof typeof LOADERS) => {
	if (started.has(key)) return;
	started.add(key);
	void LOADERS[key]().catch(() => started.delete(key));
};

/** Starts downloading the code of the page at `href` (no-op for pages already loaded or not split out). */
export const prefetch_page = (href: string): void => {
	const pathname = href.split(/[?#]/)[0];
	if (pathname === '/home') start('home');
	else if (pathname === '/agentic') start('agentic');
	else if (pathname === '/dev') start('terminal');
	else if (pathname === '/host') start('hostingOverview');
	else if (pathname === '/host/new') start('hostingNew');
	else if (pathname === '/host/existing') start('hostingExisting');
	else if (pathname.startsWith('/deployed/')) start('hostingDetails');
};

/** Once the page is idle, fetch the main pages so the first visit to each is instant. Skipped in lite mode. */
export const prefetch_when_idle = (): (() => void) => {
	if (is_lite()) return () => undefined;
	const run = () => ['/home', '/agentic', '/dev', '/host'].forEach(prefetch_page);
	const idle = (window as Window & { requestIdleCallback?: (fn: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
	if (idle) {
		const id = idle(run, { timeout: 4000 });
		return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
	}
	const timer = window.setTimeout(run, 2500);
	return () => window.clearTimeout(timer);
};
