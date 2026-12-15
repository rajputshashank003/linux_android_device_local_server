/** Terminal colour themes. Each one is self-contained so it reads well inside both app themes. */
export type TerminalThemeId = 'midnight' | 'graphite' | 'paper' | 'solarized';

export type TerminalPalette = {
	background: string;
	foreground: string;
	cursor: string;
	cursorAccent: string;
	selectionBackground: string;
	black: string;
	red: string;
	green: string;
	yellow: string;
	blue: string;
	magenta: string;
	cyan: string;
	white: string;
	brightBlack: string;
	brightRed: string;
	brightGreen: string;
	brightYellow: string;
	brightBlue: string;
	brightMagenta: string;
	brightCyan: string;
	brightWhite: string;
};

export const TERMINAL_THEMES: Record<TerminalThemeId, { label: string; dark: boolean; palette: TerminalPalette }> = {
	midnight: {
		label: 'Midnight',
		dark: true,
		palette: {
			background: '#0b100e',
			foreground: '#e4ece6',
			cursor: '#79e2a3',
			cursorAccent: '#0b100e',
			selectionBackground: '#2f4a3b',
			black: '#101613',
			red: '#ff6b70',
			green: '#7de39f',
			yellow: '#e7c978',
			blue: '#82b9ff',
			magenta: '#d5a2ff',
			cyan: '#79d9d4',
			white: '#dce7df',
			brightBlack: '#718078',
			brightRed: '#ff8589',
			brightGreen: '#9cf0b8',
			brightYellow: '#f4d98e',
			brightBlue: '#9cc9ff',
			brightMagenta: '#dfb9ff',
			brightCyan: '#98e8e3',
			brightWhite: '#ffffff',
		},
	},
	graphite: {
		label: 'Graphite',
		dark: true,
		palette: {
			background: '#17181b',
			foreground: '#d9dadf',
			cursor: '#f2f3f5',
			cursorAccent: '#17181b',
			selectionBackground: '#3a3d45',
			black: '#1f2125',
			red: '#f2777a',
			green: '#99cc99',
			yellow: '#ffcc66',
			blue: '#6699cc',
			magenta: '#cc99cc',
			cyan: '#66cccc',
			white: '#d3d4d9',
			brightBlack: '#6b6e78',
			brightRed: '#ff9799',
			brightGreen: '#b5e0b5',
			brightYellow: '#ffdb8f',
			brightBlue: '#8fb8e0',
			brightMagenta: '#ddb5dd',
			brightCyan: '#8fe0e0',
			brightWhite: '#ffffff',
		},
	},
	paper: {
		label: 'Paper',
		dark: false,
		palette: {
			background: '#fbfbf8',
			foreground: '#2a2f2c',
			cursor: '#16804d',
			cursorAccent: '#fbfbf8',
			selectionBackground: '#cfe6d8',
			black: '#2a2f2c',
			red: '#c4373b',
			green: '#1f7a45',
			yellow: '#9a6a00',
			blue: '#2a5db0',
			magenta: '#8a3fa8',
			cyan: '#1b7a80',
			white: '#d8dcd9',
			brightBlack: '#6f7772',
			brightRed: '#d9534f',
			brightGreen: '#2e9659',
			brightYellow: '#b58300',
			brightBlue: '#3b73cc',
			brightMagenta: '#a254c2',
			brightCyan: '#25939a',
			brightWhite: '#9aa19c',
		},
	},
	solarized: {
		label: 'Solarized',
		dark: true,
		palette: {
			background: '#002b36',
			foreground: '#c5d1d3',
			cursor: '#93a1a1',
			cursorAccent: '#002b36',
			selectionBackground: '#0b4a59',
			black: '#073642',
			red: '#dc322f',
			green: '#859900',
			yellow: '#b58900',
			blue: '#268bd2',
			magenta: '#d33682',
			cyan: '#2aa198',
			white: '#eee8d5',
			brightBlack: '#586e75',
			brightRed: '#cb4b16',
			brightGreen: '#9cb200',
			brightYellow: '#d3a20b',
			brightBlue: '#4ea4e6',
			brightMagenta: '#6c71c4',
			brightCyan: '#45c1b6',
			brightWhite: '#fdf6e3',
		},
	},
};

export const FONT_FAMILIES = [
	{ value: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', label: 'System monospace' },
	{ value: "'JetBrains Mono', ui-monospace, monospace", label: 'JetBrains Mono (if installed)' },
	{ value: "'Fira Code', ui-monospace, monospace", label: 'Fira Code (if installed)' },
	{ value: "'Roboto Mono', ui-monospace, monospace", label: 'Roboto Mono (if installed)' },
	{ value: 'monospace', label: 'Browser monospace' },
] as const;

export const SCROLLBACK_OPTIONS = [5000, 10000, 20000, 50000] as const;
export const CURSOR_STYLES = ['block', 'bar', 'underline'] as const;
export const EXTRA_KEYS_MODES = ['auto', 'on', 'off'] as const;
/** `auto`: GPU (WebGL) rendering when the device supports it; `compatible`: always xterm's DOM renderer. */
export const RENDERER_MODES = ['auto', 'compatible'] as const;
