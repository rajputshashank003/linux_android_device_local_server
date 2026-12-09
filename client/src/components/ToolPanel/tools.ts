import { Activity, ClipboardList, Database, FolderOpen, Server, Sparkles, TerminalSquare, type LucideIcon } from 'lucide-react';

export type ToolId = 'files' | 'clipboard' | 'agentic' | 'terminal' | 'hosting' | 'health' | 'database';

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

/** Tools that can open in the side panel. Workspace sections share the /admin page and differ by `?section=`. */
export const TOOLS: Tool[] = [
	{ id: 'files', label: 'Files', icon: FolderOpen, href: '/admin' },
	{ id: 'clipboard', label: 'Clipboard', icon: ClipboardList, href: '/admin?section=clipboard', feature: 'clipboard' },
	{ id: 'agentic', label: 'Agentic', icon: Sparkles, href: '/agentic' },
	{ id: 'terminal', label: 'Terminal', icon: TerminalSquare, href: '/dev' },
	{ id: 'hosting', label: 'Hosting', icon: Server, href: '/host' },
	{ id: 'health', label: 'Health', icon: Activity, href: '/admin?section=health', feature: 'health' },
	{ id: 'database', label: 'Database', icon: Database, href: '/admin?section=database', feature: 'databaseExplorer' },
];

export const TOOL_FEATURES = TOOLS.flatMap((tool) => (tool.feature ? [tool.feature] : []));

export const findTool = (id: string | null | undefined): Tool | undefined => TOOLS.find((tool) => tool.id === id);

/** Whether the main page already shows this tool (then it is not opened again in the panel). */
export const isToolPage = (tool: Tool, pathname: string, search: string): boolean => {
	if (tool.id === 'agentic') return pathname === '/agentic';
	if (tool.id === 'terminal') return pathname === '/dev';
	if (tool.id === 'hosting') return pathname.startsWith('/host') || pathname.startsWith('/deployed/');
	if (!WORKSPACE_PATHS.includes(pathname)) return false;
	const section = new URLSearchParams(search).get('section') || 'files';
	return section === tool.id;
};

/** A panel location must be an in-app path (never a URL to another origin). */
export const isSafePanelPath = (path: unknown): path is string =>
	typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') && path.length <= 2048;
