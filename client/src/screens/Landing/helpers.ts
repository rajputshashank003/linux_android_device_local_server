import { Activity, CloudUpload, Cpu, Eye, FolderTree, MessagesSquare, Radio, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react';

export const REPOSITORY_SLUG = 'rajputshashank003/linux_android_device_local_server';

/** Real setup commands from README.md ("Install on Linux or macOS" / Termux step 3–4). */
export const INSTALL_COMMAND = `git clone https://github.com/${REPOSITORY_SLUG}.git && cd linux_android_device_local_server && bash run_myforever.sh`;

export const NAV_LINKS = [
	{ href: '#home', label: 'Home' },
	{ href: '#features', label: 'Features' },
	{ href: '#about', label: 'About' },
	{ href: '#github', label: 'GitHub' },
] as const;

export type LandingFeature = {
	title: string;
	body: string;
	icon: LucideIcon;
	/** Bento footprint on desktop: wide = 2/3 row, full = whole row, default = 1/3 row. */
	size?: 'wide' | 'full';
	tags?: string[];
};

export const FEATURES: LandingFeature[] = [
	{
		title: 'File management',
		body: 'Browse folders, search, sort, rename, move and organize your files from one calm workspace.',
		icon: FolderTree,
		size: 'wide',
		tags: ['Search', 'Sort', 'Rename', 'Move'],
	},
	{
		title: 'Upload and download',
		body: 'Transfer files through the authenticated web interface, including multi-file uploads.',
		icon: CloudUpload,
	},
	{
		title: 'Online previews',
		body: 'Preview supported documents, images, audio and video directly in the browser.',
		icon: Eye,
	},
	{
		title: 'AI file assistance',
		body: 'Ask questions about supported files and use document-aware assistance when configured.',
		icon: Sparkles,
	},
	{
		title: 'Agentic Chat',
		body: 'A dedicated assistant interface with saved conversations and selected file attachments.',
		icon: MessagesSquare,
	},
	{
		title: 'Local AI options',
		body: 'Connect supported local models, with optional remote-provider integration available separately.',
		icon: Cpu,
	},
	{
		title: 'Live chat',
		body: 'Signed-in users can talk to each other through the server’s real-time chat.',
		icon: Radio,
	},
	{
		title: 'Health monitoring',
		body: 'Review backend, database, model, storage and resource status in the private dashboard.',
		icon: Activity,
	},
	{
		title: 'Protected file access',
		body: 'The server enforces sign-in for private files and administration, with path checks on every file operation.',
		icon: ShieldCheck,
		size: 'full',
		tags: ['Server sign-in', 'Path checks', 'Same-origin writes'],
	},
];

export const PRINCIPLES = [
	{
		title: 'Self-managed server',
		body: 'The core application is a Python server designed to run locally, including on Android through Termux.',
	},
	{
		title: 'Local persistence',
		body: 'Application records use a local SQLite database; files stay in the configured local storage folder.',
	},
	{
		title: 'Optional AI providers',
		body: 'Local inference and OpenRouter are separate choices; external processing happens only when you select it.',
	},
] as const;

export const REPO_FACTS = [
	{ label: 'Server', value: 'Python standard library' },
	{ label: 'Client', value: 'React + TypeScript' },
	{ label: 'Runs on', value: 'Android (Termux), Linux, macOS, Windows' },
	{ label: 'Storage', value: 'Local folder + SQLite' },
] as const;

export function padIndex(index: number): string {
	return String(index + 1).padStart(2, '0');
}
