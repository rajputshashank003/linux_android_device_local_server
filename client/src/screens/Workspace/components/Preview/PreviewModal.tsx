import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download, FileQuestion } from 'lucide-react';
import Modal from '../../../../components/Modal/Modal';
import PdfPreview from '../../../../components/PdfPreview/PdfPreview';
import { filesApi, type FileEntry } from '../../../../utils/api_request/files';
import { formatBytes, formatDateTime } from '../../../../utils/format';
import { previewMode, TEXT_PREVIEW_LIMIT } from '../../helpers/files';
import ImagePreview from './ImagePreview';
import TextPreview from './TextPreview';

type PreviewModalProps = {
	item: FileEntry;
	siblings: FileEntry[];
	onNavigate: (item: FileEntry) => void;
	onClose: () => void;
};

function Unavailable({ message, href }: { message: string; href: string }): React.JSX.Element {
	return (
		<div className='ws-preview-empty'>
			<FileQuestion aria-hidden='true' />
			<strong>Preview not available</strong>
			<p>{message}</p>
			<a className='button primary' href={href}>
				<Download aria-hidden='true' />
				Download
			</a>
		</div>
	);
}

function Body({ item }: { item: FileEntry }): React.JSX.Element {
	const mode = previewMode(item);
	const url = filesApi.previewUrl(item.path);
	const download = filesApi.downloadUrl(item.path);
	if (mode === 'image') return <ImagePreview url={url} name={item.name} />;
	if (mode === 'video') return <video className='ws-preview-media' controls preload='metadata' src={url} aria-label={item.name} />;
	if (mode === 'audio') return <audio className='ws-preview-audio' controls preload='metadata' src={url} aria-label={item.name} />;
	if (mode === 'pdf') return <PdfPreview url={url} />;
	if (mode === 'text' || mode === 'markdown') {
		if ((item.size ?? 0) > TEXT_PREVIEW_LIMIT) return <Unavailable message='This file is too large to preview here.' href={download} />;
		return <TextPreview path={item.path} markdown={mode === 'markdown'} />;
	}
	return <Unavailable message='This file type cannot be shown in the browser.' href={download} />;
}

/** File preview with Escape/backdrop close (shared Modal) and ←/→ to step through previewable files. */
export default function PreviewModal({ item, siblings, onNavigate, onClose }: PreviewModalProps): React.JSX.Element {
	const index = siblings.findIndex((entry) => entry.path === item.path);
	const previous = index > 0 ? siblings[index - 1] : null;
	const next = index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null;
	useEffect(() => {
		const key = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement | null;
			if (target?.closest('input, textarea, select, video, audio, [contenteditable="true"]')) return;
			if (event.key === 'ArrowLeft' && previous) onNavigate(previous);
			else if (event.key === 'ArrowRight' && next) onNavigate(next);
		};
		document.addEventListener('keydown', key);
		return () => document.removeEventListener('keydown', key);
	}, [previous, next, onNavigate]);
	const goPrevious = () => previous && onNavigate(previous);
	const goNext = () => next && onNavigate(next);
	return (
		<Modal
			title={<span className='ws-preview-title'>{item.name}</span>}
			onClose={onClose}
			width={960}
			className='ws-preview-modal'
			bodyClassName='ws-preview-body'
			footer={
				<div className='ws-preview-footer'>
					<span className='ws-preview-meta' title={formatDateTime(item.modified)}>
						{formatBytes(item.size)} · Modified {formatDateTime(item.modified)}
					</span>
					<div className='button-row'>
						{siblings.length > 1 && (
							<>
								<button type='button' className='icon-button' aria-label='Previous file' onClick={goPrevious} disabled={!previous}>
									<ChevronLeft />
								</button>
								<span className='ws-preview-count'>
									{index + 1} / {siblings.length}
								</span>
								<button type='button' className='icon-button' aria-label='Next file' onClick={goNext} disabled={!next}>
									<ChevronRight />
								</button>
							</>
						)}
						<a className='button primary' href={filesApi.downloadUrl(item.path)}>
							<Download aria-hidden='true' />
							Download
						</a>
					</div>
				</div>
			}>
			<Body key={item.path} item={item} />
		</Modal>
	);
}
