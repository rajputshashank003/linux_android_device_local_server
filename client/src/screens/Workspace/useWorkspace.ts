import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { filesApi } from '../../utils/api_request/files';
import { clipboardApi } from '../../utils/api_request/clipboard';
import { healthApi } from '../../utils/api_request/health';
import { logsApi } from '../../utils/api_request/logs';
import { databaseApi } from '../../utils/api_request/database';
import { agentApi } from '../../utils/api_request/agent';
import { operationsApi } from '../../utils/api_request/operations';
import { readStorage, writeStorage } from '../../utils/storage';
const valid = ['files', 'clipboard', 'chat', 'agent', 'direct', 'logs', 'health', 'database', 'agentic', 'dev'];
export default function useWorkspace(override?: string) {
	const [params, setParams] = useSearchParams();
	const section = override || (valid.includes(params.get('section') || '') ? params.get('section')! : 'files');
	const [path, setPathState] = useState(() => params.get('path') || '');
	const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');
	const [search, setSearch] = useState('');
	const [debouncedSearch, setDebouncedSearch] = useState('');
	useEffect(() => {
		const timer = window.setTimeout(() => setDebouncedSearch(search), 220);
		return () => window.clearTimeout(timer);
	}, [search]);
	const [status, setStatus] = useState('');
	const [clipboard, setClipboard] = useState('');
	const [dirty, setDirty] = useState(false);
	const [response, setResponse] = useState<unknown>(null);
	const [uploadProgress, setUploadProgress] = useState<{ name: string; loaded: number; total: number } | null>(null);
	const generation = useRef(0);
	const [owner] = useState(() => {
		let value = readStorage('myforever-conversation-owner');
		if (!value) {
			value = crypto.randomUUID().replaceAll('-', '');
			writeStorage('myforever-conversation-owner', value);
		}
		return value;
	});
	const setPath = useCallback(
		(value: string) => {
			setPathState(value);
			const next = new URLSearchParams(params);
			if (value) next.set('path', value);
			else next.delete('path');
			setParams(next, { replace: true });
		},
		[params, setParams],
	);
	const refresh = useCallback(async () => {
		const current = ++generation.current;
		setLoading(true);
		setError('');
		try {
			let result: unknown;
			if (section === 'files') result = debouncedSearch.trim() ? await filesApi.search(debouncedSearch) : await filesApi.list(path);
			else if (section === 'clipboard') {
				const value = await clipboardApi.get();
				if (!dirty && document.activeElement?.id !== 'shared-clipboard') setClipboard(value.text);
				result = value;
			} else if (section === 'health') result = await healthApi.snapshot();
			else if (section === 'logs') result = await logsApi.list();
			else if (section === 'database') result = await databaseApi.overview();
			else if (section === 'agent') {
				const [a, f, l] = await Promise.all([agentApi.status(), agentApi.files(), agentApi.localStatus()]);
				result = { agent: a, files: f.items, local: l };
			} else if (section === 'direct') result = await operationsApi.directStatus();
			else if (section === 'agentic') {
				const [conversations, memory, agent, local, rag] = await Promise.all([
					operationsApi.conversations(owner),
					healthApi.memory(),
					agentApi.status(),
					agentApi.localStatus(),
					agentApi.ragStatus(),
				]);
				result = { conversations: conversations.conversations, memory, agent, local, rag };
			} else if (section === 'dev') result = await agentApi.status();
			if (current !== generation.current) return;
			setResponse(result);
			const object = result && typeof result === 'object' ? (result as Record<string, unknown>) : {};
			setItems(
				Array.isArray(object.items)
					? (object.items as Array<Record<string, unknown>>)
					: Array.isArray(object.apps)
						? (object.apps as Array<Record<string, unknown>>)
						: [],
			);
		} catch (cause) {
			if (current === generation.current) setError(cause instanceof Error ? cause.message : 'Request failed.');
		} finally {
			if (current === generation.current) setLoading(false);
		}
	}, [section, path, debouncedSearch, dirty, owner]);
	useEffect(() => {
		void refresh();
	}, [refresh]);
	useEffect(() => {
		const interval =
			section === 'clipboard' ? 2500 : section === 'health' ? 4000 : section === 'logs' ? 5000 : section === 'agentic' ? 3000 : 0;
		if (!interval) return;
		const timer = window.setInterval(() => void refresh(), interval);
		return () => window.clearInterval(timer);
	}, [section, refresh]);
	const action = useCallback(
		async (name: string, data: Record<string, unknown> = {}) => {
			setStatus('Working…');
			try {
				let result: unknown;
				if (name === 'upload') {
					const file = data.file as File;
					setUploadProgress({ name: file.name, loaded: 0, total: file.size });
					result = await filesApi.upload(path, file, (loaded, total) => setUploadProgress({ name: file.name, loaded, total }));
					setUploadProgress(null);
				} else if (name === 'mkdir') result = await filesApi.mkdir(path, String(data.name || ''));
				else if (name === 'rename') result = await filesApi.rename(String(data.path || ''), String(data.name || ''));
				else if (name === 'move') result = await filesApi.move(String(data.path || ''), String(data.destination || ''));
				else if (name === 'delete') result = await filesApi.remove(String(data.path || ''));
				else if (name === 'clipboard-save') {
					result = await clipboardApi.set(clipboard);
					setDirty(false);
				} else if (name === 'agent-ask') result = await agentApi.ask(data);
				else if (name === 'direct-diagnose') result = await operationsApi.directAction('diagnose');
				else if (name === 'direct-configure') result = await operationsApi.directAction('configure', data);
				else if (name === 'direct-start') result = await operationsApi.directAction('start', data);
				else if (name === 'direct-stop') result = await operationsApi.directAction('stop', data);
				else if (name === 'direct-restart') result = await operationsApi.directAction('restart', data);
				else if (name === 'direct-logs') result = await operationsApi.directLogs();
				else if (name === 'conversation-new') result = await operationsApi.createConversation({ owner, title: 'New chat', model: '' });
				else if (name === 'agentic-ask') result = await operationsApi.agenticAsk({ ...data, owner });
				setStatus('Done.');
				await refresh();
				return result;
			} catch (cause) {
				const message = cause instanceof Error ? cause.message : 'Request failed.';
				setStatus(message);
				setUploadProgress(null);
				throw cause;
			}
		},
		[path, clipboard, refresh, owner],
	);
	return useMemo(
		() => ({
			section,
			owner,
			path,
			setPath,
			items,
			loading,
			error,
			refresh,
			search,
			setSearch,
			status,
			action,
			clipboard,
			setClipboard,
			dirty,
			setDirty,
			response,
			setResponse,
			uploadProgress,
		}),
		[section, owner, path, setPath, items, loading, error, refresh, search, status, action, clipboard, dirty, response, uploadProgress],
	);
}
