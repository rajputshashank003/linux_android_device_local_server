import { RefreshCw, Search } from 'lucide-react';
import { useAgentContext } from '../context';
import { MAX_SELECTED_FILES, MAX_SELECTED_IMAGES } from '../helpers';
import type { KindFilter } from '../useAgentFiles';
import FileRow from './FileRow';

const KINDS: Array<{ value: KindFilter; label: string }> = [
	{ value: 'all', label: 'All' },
	{ value: 'document', label: 'Docs' },
	{ value: 'pdf', label: 'PDFs' },
	{ value: 'image', label: 'Images' },
];

/** Left column: searchable, filterable shared-file selector with per-file index status. */
export default function FilePicker(): React.JSX.Element {
	const { files, selected, imageCount, selectionNotice, clearSelection, loading, loadError, load, features } = useAgentContext();
	const job = files.rag.job;
	const unindexed = selected.filter((path) => {
		const file = files.files.find((entry) => entry.path === path);
		return file?.indexable && files.indexed.get(path)?.status !== 'ready';
	});
	return (
		<section className='agent-card agent-files' aria-labelledby='agent-files-title'>
			<header className='agent-card-head'>
				<div>
					<p className='eyebrow'>Context</p>
					<h2 id='agent-files-title'>Shared files</h2>
				</div>
				<button type='button' className='icon-button ghost sm' aria-label='Refresh files' onClick={() => void load()} disabled={loading}>
					<RefreshCw aria-hidden='true' className={loading ? 'agent-spin' : undefined} />
				</button>
			</header>
			<div className='agent-files-tools'>
				<label className='agent-search'>
					<Search aria-hidden='true' />
					<span className='sr-only'>Search files</span>
					<input
						type='search'
						className='input'
						placeholder='Search name, path or tag'
						value={files.query}
						onChange={(event) => files.setQuery(event.target.value)}
					/>
				</label>
				<div className='pill-tabs agent-kinds' role='group' aria-label='File type'>
					{KINDS.map((kind) => (
						<button key={kind.value} type='button' aria-pressed={files.kind === kind.value} onClick={() => files.setKind(kind.value)}>
							{kind.label}
						</button>
					))}
				</div>
				{files.tags.length > 0 && (
					<div className='agent-tags' role='group' aria-label='Filter by tag'>
						{files.tags.map((tag) => (
							<button
								key={tag}
								type='button'
								className='agent-chip'
								aria-pressed={files.tag === tag}
								onClick={() => files.setTag(files.tag === tag ? '' : tag)}>
								#{tag}
							</button>
						))}
					</div>
				)}
			</div>
			<div className='agent-files-meta'>
				<span className='mono'>
					{selected.length}/{MAX_SELECTED_FILES} files selected · {imageCount}/{MAX_SELECTED_IMAGES} images
				</span>
				{selected.length > 0 && (
					<button type='button' className='button ghost sm' onClick={clearSelection}>
						Clear
					</button>
				)}
			</div>
			{selectionNotice && (
				<p className='agent-inline-note' role='status'>
					{selectionNotice}
				</p>
			)}
			{features.rag && job?.running && (
				<div className='agent-rag-job' role='status'>
					<span>
						Indexing {job.done ?? 0}/{job.total ?? 0}
						{job.current ? ` · ${job.current}` : ''}
					</span>
					<progress max={job.total || 1} value={job.done ?? 0} aria-label='Indexing progress' />
				</div>
			)}
			{features.rag && unindexed.length > 0 && !job?.running && (
				<button
					type='button'
					className='button sm agent-index-selected'
					onClick={() => void files.startIndex(unindexed)}
					disabled={files.ragBusy !== null}>
					Index {unindexed.length} selected
				</button>
			)}
			{loading ? (
				<div className='agent-file-list' aria-busy='true'>
					<p className='sr-only' role='status'>
						Loading files and model configuration…
					</p>
					{[0, 1, 2, 3, 4].map((key) => (
						<div key={key} className='skeleton agent-file-skeleton' />
					))}
				</div>
			) : loadError && !files.files.length ? (
				<div className='notice error agent-load-error' role='alert'>
					<span>{loadError}</span>
					<button type='button' className='button sm' onClick={() => void load()}>
						Retry
					</button>
				</div>
			) : files.visible.length ? (
				<ul className='agent-file-list' aria-label='Agent files'>
					{files.visible.map((file) => (
						<FileRow key={file.path} file={file} />
					))}
				</ul>
			) : (
				<div className='empty-state agent-empty'>
					<strong>No matching files.</strong>
					<p>{files.files.length ? 'Try another search, type or tag.' : 'Upload files to Shared to use them as context.'}</p>
				</div>
			)}
			{files.matching.length > files.visible.length && (
				<p className='agent-files-more'>
					Showing {files.visible.length} of {files.matching.length}. Refine the search to see more.
				</p>
			)}
		</section>
	);
}
