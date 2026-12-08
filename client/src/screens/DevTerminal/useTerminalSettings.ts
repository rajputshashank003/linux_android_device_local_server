import { useCallback, useState } from 'react';
import { readStorage, writeStorage } from '../../utils/storage';
import {
	clampFontSize,
	DEFAULT_SETTINGS,
	normalizeSettings,
	parseStoredSettings,
	serializeSettings,
	SETTINGS_STORAGE_KEY,
	type TerminalSettings,
} from './helpers';

export type SettingsApi = {
	settings: TerminalSettings;
	update: (patch: Partial<TerminalSettings>) => void;
	stepFontSize: (delta: number) => void;
	resetFontSize: () => void;
	reset: () => void;
};

const persist = (next: TerminalSettings): void =>
	writeStorage(SETTINGS_STORAGE_KEY, serializeSettings(readStorage(SETTINGS_STORAGE_KEY, '{}'), next));

/** Terminal preferences, persisted in localStorage merged with whatever else is stored under the same key. */
const useTerminalSettings = (): SettingsApi => {
	const [settings, setSettings] = useState<TerminalSettings>(() =>
		normalizeSettings(parseStoredSettings(readStorage(SETTINGS_STORAGE_KEY, '{}'))),
	);

	const update = useCallback((patch: Partial<TerminalSettings>) => {
		setSettings((current) => {
			const next = normalizeSettings({ ...current, ...patch });
			persist(next);
			return next;
		});
	}, []);

	const stepFontSize = useCallback((delta: number) => {
		setSettings((current) => {
			const next = { ...current, fontSize: clampFontSize(current.fontSize + delta) };
			persist(next);
			return next;
		});
	}, []);

	const resetFontSize = useCallback(() => update({ fontSize: DEFAULT_SETTINGS.fontSize }), [update]);
	const reset = useCallback(() => update(DEFAULT_SETTINGS), [update]);

	return { settings, update, stepFontSize, resetFontSize, reset };
};

export default useTerminalSettings;
