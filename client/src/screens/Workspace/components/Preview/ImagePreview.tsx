import { useState } from 'react';
import { ImageOff } from 'lucide-react';

type ImagePreviewProps = { url: string; name: string };

export default function ImagePreview({ url, name }: ImagePreviewProps): React.JSX.Element {
	const [state, setState] = useState<'loading' | 'loaded' | 'error'>('loading');
	const loaded = () => setState('loaded');
	const failed = () => setState('error');
	return (
		<div className={`ws-image-wrap is-${state}`}>
			{state === 'loading' && (
				<div className='ws-preview-status' role='status'>
					<span className='spinner' aria-hidden='true' />
					Loading image…
				</div>
			)}
			{state === 'error' ? (
				<div className='ws-preview-status' role='alert'>
					<ImageOff aria-hidden='true' />
					Image could not be loaded. Check the connection and try again.
				</div>
			) : (
				<img className='ws-preview-image' src={url} alt={name} onLoad={loaded} onError={failed} />
			)}
		</div>
	);
}
