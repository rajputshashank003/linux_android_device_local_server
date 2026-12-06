import { createContext, useContext } from 'react';
export type DevValue = {
	connection: string;
	setConnection: (value: string) => void;
	session: string;
	setSession: (value: string) => void;
	cwd: string;
	setCwd: (value: string) => void;
	error: string;
	setError: (value: string) => void;
};
export const DevContext = createContext<DevValue | null>(null);
export function useDevContext(): DevValue {
	const value = useContext(DevContext);
	if (!value) throw new Error('Dev terminal requires DevContext.');
	return value;
}
