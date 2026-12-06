import { createContext, useContext } from 'react';
export type HostValue = {
	view: string;
	apps: Array<Record<string, unknown>>;
	status: Record<string, unknown> | null;
	loading: boolean;
	error: string;
	refresh: () => Promise<void>;
	deploy: (data: Record<string, unknown>) => Promise<string>;
	operate: (id: string, action: string, extra?: Record<string, unknown>) => Promise<void>;
};
export const HostContext = createContext<HostValue | null>(null);
export function useHostContext(): HostValue {
	const value = useContext(HostContext);
	if (!value) throw new Error('Hosting screen must be inside HostContext.');
	return value;
}
