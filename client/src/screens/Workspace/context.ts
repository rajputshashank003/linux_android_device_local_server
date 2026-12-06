import { createContext, useContext } from 'react';
export type WorkspaceValue = {
	section: string;
	owner: string;
	path: string;
	setPath: (path: string) => void;
	items: Array<Record<string, unknown>>;
	loading: boolean;
	error: string;
	refresh: () => Promise<void>;
	search: string;
	setSearch: (value: string) => void;
	status: string;
	action: (name: string, data?: Record<string, unknown>) => Promise<unknown>;
	clipboard: string;
	setClipboard: (value: string) => void;
	dirty: boolean;
	setDirty: (value: boolean) => void;
	response: unknown;
	uploadProgress: { name: string; loaded: number; total: number } | null;
	setResponse: (value: unknown) => void;
};
export const WorkspaceContext = createContext<WorkspaceValue | null>(null);
export function useWorkspaceContext(): WorkspaceValue {
	const value = useContext(WorkspaceContext);
	if (!value) throw new Error('Workspace child requires WorkspaceContext.');
	return value;
}
