import { apiRequest } from './utils';
export type Capabilities = {
	management?: boolean;
	preview?: boolean;
	zip?: boolean;
	devTerminal?: boolean;
	hosting?: boolean;
	[key: string]: boolean | undefined;
};
// Legacy ui.html fallback when /api/capabilities fails: an old handler, so writes and previews stay off.
export const CAPABILITIES_FALLBACK: Capabilities = { management: false, preview: false, zip: false };
export async function getCapabilities(): Promise<Capabilities> {
	try {
		return await apiRequest<Capabilities>('/api/capabilities');
	} catch {
		return { ...CAPABILITIES_FALLBACK };
	}
}
