import { useCallback, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { filesApi } from '../../../utils/api_request/files';

export type UploadStatus = 'queued' | 'uploading' | 'done' | 'error' | 'cancelled';
export type UploadItem = { id: string; name: string; loaded: number; total: number; status: UploadStatus; error?: string };

let counter = 0;

/** Sequential uploads with per-file progress, one AbortController per batch and a summary toast. */
export default function useUpload(onUploaded: () => void | Promise<void>) {
	const [uploads, setUploads] = useState<UploadItem[]>([]);
	const [busy, setBusy] = useState(false);
	const controller = useRef<AbortController | null>(null);

	const patch = useCallback((id: string, change: Partial<UploadItem>) => {
		setUploads((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)));
	}, []);

	const start = useCallback(
		async (files: File[], folder: string) => {
			if (!files.length || controller.current) return;
			const abort = new AbortController();
			controller.current = abort;
			const batch = files.map((file) => ({ file, id: `up-${++counter}` }));
			setUploads(batch.map(({ file, id }) => ({ id, name: file.name, loaded: 0, total: file.size, status: 'queued' })));
			setBusy(true);
			let done = 0;
			let failed = 0;
			for (const { file, id } of batch) {
				if (abort.signal.aborted) {
					patch(id, { status: 'cancelled' });
					continue;
				}
				patch(id, { status: 'uploading' });
				try {
					await filesApi.upload(folder, file, (loaded, total) => patch(id, { loaded, total }), abort.signal);
					patch(id, { status: 'done', loaded: file.size });
					done += 1;
				} catch (cause) {
					if (abort.signal.aborted) patch(id, { status: 'cancelled' });
					else {
						failed += 1;
						patch(id, { status: 'error', error: cause instanceof Error ? cause.message : 'Upload failed.' });
					}
				}
			}
			controller.current = null;
			setBusy(false);
			const cancelled = abort.signal.aborted;
			const plural = (n: number) => `${n} file${n === 1 ? '' : 's'}`;
			if (cancelled) toast(`Upload cancelled${done ? ` · ${plural(done)} uploaded` : ''}`);
			else if (failed && done) toast.error(`${plural(done)} uploaded, ${failed} failed`);
			else if (failed) toast.error(failed === 1 ? 'Upload failed' : `${plural(failed)} failed to upload`);
			else toast.success(`Uploaded ${plural(done)}`);
			if (done) await onUploaded();
		},
		[onUploaded, patch],
	);

	const cancel = useCallback(() => controller.current?.abort(), []);
	const dismiss = useCallback(() => {
		if (!controller.current) setUploads([]);
	}, []);

	return { uploads, busy, start, cancel, dismiss };
}

export type UploadState = ReturnType<typeof useUpload>;
