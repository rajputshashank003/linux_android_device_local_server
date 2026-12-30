import { LayoutGrid, Server, Sparkles, TerminalSquare, type LucideIcon } from 'lucide-react';

export type ToolId = 'tools' | 'agentic' | 'terminal' | 'hosting';

export type Tool = {
	id: ToolId;
	label: string;
	icon: LucideIcon;
	/** The tool's own page; also the first location of its side panel. */
	href: string;
	/** Capability that must be on (see CapabilitiesContext); tools without one are always listed. */
	feature?: string;
};

const WORKSPACE_PATHS = ['/admin', '/admin/login'];

/** The workspace page and its sections (Files, Clipboard, Logs, Health…) open beside any page as one "Tools" entry. */
export const TOOLS: Tool[] = [
	{ id: 'tools', label: 'Tools', icon: LayoutGrid, href: '/admin?section=clipboard' },
	{ id: 'agentic', label: 'Agentic', icon: Sparkles, href: '/agentic' },
	{ id: 'terminal', label: 'Terminal', icon: TerminalSquare, href: '/dev' },
	{ id: 'hosting', label: 'Hosting', icon: Server, href: '/host' },
];

/** Tool ids saved by earlier versions: each was one workspace section, now part of Tools. */
export const LEGACY_TOOLS: Record<string, string> = {
	files: '/admin',
	clipboard: '/admin?section=clipboard',
	health: '/admin?section=health',
	database: '/admin?section=database',
};

export const TOOL_FEATURES = TOOLS.flatMap((tool) => (tool.feature ? [tool.feature] : []));

export const findTool = (id: string | null | undefined): Tool | undefined => TOOLS.find((tool) => tool.id === id);

const section_of = (pathname: string, search: string): string | null =>
	WORKSPACE_PATHS.includes(pathname) ? new URLSearchParams(search).get('section') || 'files' : null;

/**
 * Whether the main page already is this tool (then it is not opened again in the panel). Tools is never "the page":
 * it opens beside the workspace too, on a different section (see toolsPanelPath).
 */
export const isToolPage = (tool: Tool, pathname: string): boolean => {
	if (tool.id === 'agentic') return pathname === '/agentic';
	if (tool.id === 'terminal') return pathname === '/dev';
	if (tool.id === 'hosting') return pathname.startsWith('/host') || pathname.startsWith('/deployed/');
	return false;
};

/**
 * Where the Tools panel opens: the section used last in the panel, unless the page already shows it; then Clipboard,
 * or Files when the page is Clipboard.
 */
export const toolsPanelPath = (pathname: string, search: string, last: string | null): string => {
	const page_section = section_of(pathname, search);
	if (last && isSafePanelPath(last)) {
		const url = new URL(last, 'http://local');
		const last_section = section_of(url.pathname, url.search);
		if (last_section && last_section !== page_section) return last;
	}
	return page_section === 'clipboard' ? '/admin' : '/admin?section=clipboard';
};

/** Names of the workspace sections, for the Tools panel header. */
const SECTION_LABELS: Record<string, string> = {
	files: 'Files',
	agent: 'Agent',
	clipboard: 'Clipboard',
	chat: 'Chat',
	health: 'Health',
	logs: 'Logs',
	cron: 'Cron jobs',
	direct: 'Direct hosting',
	database: 'Database',
};

/** The section a Tools panel shows ("Logs"), or null for other tools and unknown sections. */
export const panelSection = (tool: ToolId, path: string): string | null => {
	if (tool !== 'tools' || !isSafePanelPath(path)) return null;
	const url = new URL(path, 'http://local');
	return SECTION_LABELS[section_of(url.pathname, url.search) ?? ''] ?? null;
};

/** A panel location must be an in-app path (never a URL to another origin). */
export const isSafePanelPath = (path: unknown): path is string =>
	typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') && path.length <= 2048;
