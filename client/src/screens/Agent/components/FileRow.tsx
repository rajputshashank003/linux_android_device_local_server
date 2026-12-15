import { Database, FileText, Image as ImageIcon, File as FileIcon, Tag, Trash2 } from 'lucide-react';
import { formatBytes } from '../../../utils/format';
import type { AgentFile } from '../../../utils/api_request/agent';
import { useAgentContext } from '../context';
import { fileKind } from '../helpers';

const KIND_ICON = { image: ImageIcon, pdf: FileText, document: FileText, other: FileIcon, folder: FileIcon };

/** One selectable shared file with its tags and local index status. */
export default function FileRow({ file }: { file: AgentFile }): React.JSX.Element {
	const { files, selected, toggleFile, features } = useAgentContext();
	const kind = fileKind(file);
	const Icon = KIND_ICON[kind];
	const doc = files.indexed.get(file.path);
	const busy = files.ragBusy === file.path;
	const checked = selected.includes(file.path);
	const indexState =
		doc?.status === 'ready'
			? { tone: 'success', label: `Indexed · ${doc.chunk_count ?? 0} chunks` }
			: doc?.status === 'error'
				? { tone: 'danger', label: 'Index error' }
				: doc?.status
					? { tone: 'info', label: doc.status }
					: null;
	return (
		<li className='agent-file' data-selected={checked || undefined}>
			<label className='agent-file-main'>
				<input type='checkbox' checked={checked} onChange={(event) => toggleFile(file, event.target.checked)} />
				<Icon aria-hidden='true' className='agent-file-icon' />
				<span className='agent-file-text'>
					<span className='agent-file-name'>{file.name}</span>
					<span className='agent-file-sub'>
						{file.size != null && <span>{formatBytes(file.size)}</span>}
						{features.rag && indexState && (
							<span className={`badge ${indexState.tone}`} title={doc?.error ?? undefined}>
								{indexState.label}
							</span>
						)}
						{(file.tags ?? []).map((tag) => (
							<span key={tag} className='agent-file-tag'>
								#{tag}
							</span>
						))}
					</span>
				</span>
			</label>
			<div className='agent-file-actions'>
				<button
					type='button'
					className='icon-button ghost sm'
					aria-label={`Edit tags for ${file.name}`}
					onClick={() => void files.saveTags(file)}>
					<Tag aria-hidden='true' />
				</button>
				{features.rag &&
					file.indexable &&
					(doc ? (
						<button
							type='button'
							className='icon-button ghost sm'
							aria-label={`Remove ${file.name} from index`}
							disabled={busy}
							onClick={() => void files.removeIndex(file.path)}>
							<Trash2 aria-hidden='true' />
						</button>
					) : (
						<button
							type='button'
							className='icon-button ghost sm'
							aria-label={`Index ${file.name}`}
							disabled={busy || Boolean(files.rag.job?.running)}
							onClick={() => void files.startIndex([file.path])}>
							<Database aria-hidden='true' />
						</button>
					))}
			</div>
		</li>
	);
}
