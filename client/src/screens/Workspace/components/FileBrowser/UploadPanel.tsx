import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { formatBytes } from '../../../../utils/format';
import type { UploadItem } from '../../hooks/useUpload';

type UploadPanelProps = {
	uploads: UploadItem[];
	busy: boolean;
	onCancel: () => void;
	onDismiss: () => void;
};

const LABEL: Record<UploadItem['status'], string> = {
	queued: 'Waiting',
	uploading: 'Uploading',
	done: 'Uploaded',
	error: 'Failed',
	cancelled: 'Cancelled',
};

export default function UploadPanel({ uploads, busy, onCancel, onDismiss }: UploadPanelProps): React.JSX.Element | null {
	if (!uploads.length) return null;
	const finished = uploads.filter((item) => item.status === 'done').length;
	return (
		<section className='ws-uploads card' aria-label='Uploads'>
			<header className='ws-uploads-head'>
				<strong role='status'>
					{busy ? `Uploading ${finished + 1} of ${uploads.length}` : `${finished} of ${uploads.length} uploaded`}
				</strong>
				{busy ? (
					<button type='button' className='button sm' onClick={onCancel}>
						Cancel
					</button>
				) : (
					<button type='button' className='icon-button ghost sm' aria-label='Dismiss uploads' onClick={onDismiss}>
						<X />
					</button>
				)}
			</header>
			<ul className='ws-upload-list'>
				{uploads.map((item) => {
					const percent = item.total ? Math.round((item.loaded / item.total) * 100) : item.status === 'done' ? 100 : 0;
					return (
						<li key={item.id} className={`ws-upload is-${item.status}`}>
							<div className='ws-upload-line'>
								<span className='ws-upload-name' title={item.name}>
									{item.name}
								</span>
								<span className='ws-upload-state'>
									{item.status === 'done' && <CircleCheck aria-hidden='true' />}
									{item.status === 'error' && <CircleAlert aria-hidden='true' />}
									{item.status === 'uploading' ? `${percent}%` : LABEL[item.status]} · {formatBytes(item.total)}
								</span>
							</div>
							<div
								className='ws-progress'
								role='progressbar'
								aria-label={`${item.name} upload progress`}
								aria-valuemin={0}
								aria-valuemax={100}
								aria-valuenow={percent}>
								<span style={{ width: `${percent}%` }} />
							</div>
							{item.error && <small className='ws-upload-error'>{item.error}</small>}
						</li>
					);
				})}
			</ul>
		</section>
	);
}
