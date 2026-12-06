export {};
declare global {
	interface Window {
		Terminal?: new (options: Record<string, unknown>) => XTermInstance;
		FitAddon?: { FitAddon: new () => XTermFitAddon };
	}
	interface XTermInstance {
		open(parent: HTMLElement): void;
		loadAddon(addon: XTermFitAddon): void;
		write(data: string | Uint8Array, callback?: () => void): void;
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
}
