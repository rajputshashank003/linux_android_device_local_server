export {};
declare global {
	interface Window {
		Terminal?: new (options: Record<string, unknown>) => XTermInstance;
		FitAddon?: { FitAddon: new () => XTermFitAddon };
		/** Optional GPU renderer (`/assets/xterm/addon-webgl.js`). */
		WebglAddon?: { WebglAddon: new () => XTermWebglAddon };
	}
	interface XTermInstance {
		open(parent: HTMLElement): void;
		loadAddon(addon: XTermFitAddon | XTermWebglAddon): void;
		write(data: string | Uint8Array, callback?: () => void): void;
		refresh(start: number, end: number): void;
		onRender(callback: (range: { start: number; end: number }) => void): { dispose(): void };
		onData(callback: (data: string) => void): { dispose(): void };
		onScroll(callback: (position: number) => void): { dispose(): void };
		focus(): void;
		clear(): void;
		reset(): void;
		scrollToBottom(): void;
		scrollLines(amount: number): void;
		getSelection(): string;
		options: Record<string, unknown>;
		attachCustomKeyEventHandler?(callback: (event: KeyboardEvent) => boolean): void;
		cols: number;
		rows: number;
		buffer: { active: { baseY: number } };
		dispose(): void;
	}
	interface XTermFitAddon {
		fit(): void;
		dispose?(): void;
	}
	interface XTermWebglAddon {
		onContextLoss(callback: () => void): { dispose(): void };
		dispose(): void;
	}
}
