/**
 * Lite mode: solid surfaces and no animation for low-end phones. The choice is applied before first paint by the
 * inline script in index.html/admin.html (`data-lite` on <html>); this module changes it at run time.
 */
export type LitePreference = 'auto' | 'on' | 'off';
export const LITE_STORAGE_KEY = 'myforever-lite';

type DeviceNavigator = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };

export const read_lite_preference = (): LitePreference => {
	try {
		const value = window.localStorage.getItem(LITE_STORAGE_KEY);
		return value === 'on' || value === 'off' ? value : 'auto';
	} catch {
		return 'auto';
	}
};

/** The same rule as the inline head script: ≤2 GB RAM, ≤2 cores or Data Saver. */
export const low_end_device = (nav: DeviceNavigator = navigator as DeviceNavigator): boolean =>
	Boolean(
		(nav.deviceMemory && nav.deviceMemory <= 2) || nav.connection?.saveData || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2),
	);

export const lite_active = (preference: LitePreference, nav?: DeviceNavigator): boolean =>
	preference === 'on' || (preference === 'auto' && low_end_device(nav));

export const set_lite_preference = (preference: LitePreference): void => {
	try {
		window.localStorage.setItem(LITE_STORAGE_KEY, preference);
	} catch {
		/* optional storage */
	}
	document.documentElement.dataset.lite = lite_active(preference) ? 'true' : 'false';
};

export const is_lite = (): boolean => document.documentElement.dataset.lite === 'true';
