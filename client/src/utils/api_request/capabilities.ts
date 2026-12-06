import { apiRequest } from './utils';
export type Capabilities = { devTerminal: boolean; management: boolean; preview: boolean; hosting: boolean; [key: string]: boolean };
const fallback: Capabilities = { devTerminal: false, management: false, preview: true, hosting: false };
export async function getCapabilities(): Promise<Capabilities> { try { return await apiRequest<Capabilities>('/api/capabilities'); } catch { return fallback; } }
