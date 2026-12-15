import { afterEach, describe, expect, it } from 'vitest';
import { is_lite, lite_active, low_end_device, read_lite_preference, set_lite_preference } from './lite_mode';

describe('lite_mode', () => {
	afterEach(() => {
		window.localStorage.clear();
		delete document.documentElement.dataset.lite;
	});

	it('detects low-end devices like the head script', () => {
		expect(low_end_device({ deviceMemory: 2, hardwareConcurrency: 8 } as never)).toBe(true);
		expect(low_end_device({ deviceMemory: 8, hardwareConcurrency: 2 } as never)).toBe(true);
		expect(low_end_device({ deviceMemory: 8, hardwareConcurrency: 8, connection: { saveData: true } } as never)).toBe(true);
		expect(low_end_device({ deviceMemory: 8, hardwareConcurrency: 8 } as never)).toBe(false);
		expect(low_end_device({} as never)).toBe(false);
	});

	it('on and off override the device check', () => {
		const slow = { deviceMemory: 1 } as never;
		expect(lite_active('auto', slow)).toBe(true);
		expect(lite_active('off', slow)).toBe(false);
		expect(lite_active('on', { deviceMemory: 16 } as never)).toBe(true);
	});

	it('saves the choice and applies it to the document', () => {
		expect(read_lite_preference()).toBe('auto');
		set_lite_preference('on');
		expect(read_lite_preference()).toBe('on');
		expect(is_lite()).toBe(true);
		set_lite_preference('off');
		expect(is_lite()).toBe(false);
	});
});
