import type { Capabilities } from '../../utils/api_request/capabilities';

/** Which React page entry serves a path (all of them are the same admin.html bundle), or null. */
export const page_of = (path: string): 'reactAdmin' | 'reactHost' | 'reactDev' | null => {
	const pathname = path.split(/[?#]/)[0];
	if (['/home', '/admin', '/admin/login', '/agentic'].includes(pathname)) return 'reactAdmin';
	if (pathname === '/host' || pathname.startsWith('/host/') || pathname.startsWith('/deployed/')) return 'reactHost';
	if (pathname === '/dev') return 'reactDev';
	return null;
};

/**
 * Whether a link can change page inside this app instead of loading it from the server: only when the server has
 * said (per browser, via /api/capabilities) that React serves the target page. Until then, and for classic pages,
 * links load normally so the server keeps choosing.
 */
export const routes_in_app = (path: string, capabilities: Capabilities | undefined, loaded: boolean): boolean => {
	const page = page_of(path);
	return Boolean(loaded && page && capabilities?.[page] === true);
};

/** A click the browser should handle itself (new tab, download, another button). */
export const is_modified_click = (event: React.MouseEvent): boolean =>
	event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
