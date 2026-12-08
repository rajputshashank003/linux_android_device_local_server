import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useDialog } from '../../components/Dialog/DialogContext';
import { agentApi, type AgentFile, type RagDocument, type RagStatus } from '../../utils/api_request/agent';
import { errorText, fileKind } from './helpers';

export type KindFilter = 'all' | 'document' | 'pdf' | 'image';
const VISIBLE_LIMIT = 250;
const RAG_POLL_MS = 1000;

/** Shared-file list, filters, tags and the local RAG index for the Agent section. */
export default function useAgentFiles() {
	const [files, setFiles] = useState<AgentFile[]>([]),
		[rag, setRag] = useState<RagStatus>({}),
		[query, setQuery] = useState(''),
		[kind, setKind] = useState<KindFilter>('all'),
		[tag, setTag] = useState(''),
		[ragBusy, setRagBusy] = useState<string | null>(null);
	const dialog = useDialog();

	const tags = useMemo(() => [...new Set(files.flatMap((file) => file.tags ?? []))].sort((a, b) => a.localeCompare(b)), [files]);
	const matching = useMemo(() => {
		const needle = query.trim().toLowerCase();
		return files.filter((file) => {
			if (file.folder) return false;
			if (kind !== 'all' && fileKind(file) !== kind) return false;
			if (tag && !(file.tags ?? []).includes(tag)) return false;
			return !needle || `${file.name} ${file.path} ${(file.tags ?? []).join(' ')}`.toLowerCase().includes(needle);
		});
	}, [files, query, kind, tag]);
	const visible = useMemo(() => matching.slice(0, VISIBLE_LIMIT), [matching]);
	const indexed = useMemo(() => new Map<string, RagDocument>((rag.documents ?? []).map((doc) => [doc.path, doc])), [rag]);

	const ragRunning = Boolean(rag.job?.running);
	useEffect(() => {
		if (!ragRunning) return;
		const timer = window.setTimeout(
			() =>
				void agentApi
					.ragStatus()
					.then(setRag)
					.catch(() => toast.error('Index status is unavailable.')),
			RAG_POLL_MS,
		);
		return () => window.clearTimeout(timer);
	}, [ragRunning, rag]);

	const reloadFiles = useCallback(async () => {
		const result = await agentApi.files();
		setFiles(result.items ?? []);
	}, []);

	const saveTags = useCallback(
		async (file: AgentFile) => {
			const value = await dialog.prompt({
				title: `Tags for ${file.name}`,
				label: 'Comma-separated tags',
				defaultValue: (file.tags ?? []).join(', '),
				placeholder: 'work, invoices, 2026',
			});
			if (value === null) return;
			const next = value
				.split(',')
				.map((entry) => entry.trim())
				.filter(Boolean);
			try {
				await agentApi.tags({ path: file.path, tags: next });
				setFiles((current) => current.map((entry) => (entry.path === file.path ? { ...entry, tags: next } : entry)));
				toast.success(`Tags saved for ${file.name}.`);
			} catch (error) {
				toast.error(errorText(error, 'Could not save tags.'));
			}
		},
		[dialog],
	);

	const startIndex = useCallback(async (paths: string[]) => {
		if (!paths.length) return;
		setRagBusy(paths[0]);
		try {
			await agentApi.ragAction('index', { paths });
			setRag(await agentApi.ragStatus());
			toast.success(paths.length === 1 ? 'Indexing started.' : `Indexing ${paths.length} files.`);
		} catch (error) {
			toast.error(errorText(error, 'Index job could not start.'));
		} finally {
			setRagBusy(null);
		}
	}, []);

	const removeIndex = useCallback(
		async (path: string) => {
			const ok = await dialog.confirm({
				title: 'Remove from index?',
				message: 'The file is removed from the local document index. The source file is not deleted.',
				confirmLabel: 'Remove',
				danger: true,
			});
			if (!ok) return;
			setRagBusy(path);
			try {
				await agentApi.ragAction('remove', { path });
				setRag(await agentApi.ragStatus());
				toast.success('Removed from the index.');
			} catch (error) {
				toast.error(errorText(error, 'Could not remove the index.'));
			} finally {
				setRagBusy(null);
			}
		},
		[dialog],
	);

	return {
		files,
		setFiles,
		rag,
		setRag,
		query,
		setQuery,
		kind,
		setKind,
		tag,
		setTag,
		tags,
		matching,
		visible,
		indexed,
		ragBusy,
		reloadFiles,
		saveTags,
		startIndex,
		removeIndex,
	};
}
