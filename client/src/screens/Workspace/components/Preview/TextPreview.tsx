import { useEffect, useState } from 'react';
import MarkdownText from '../../../../components/MarkdownText/MarkdownText';
import { filesApi } from '../../../../utils/api_request/files';

type TextPreviewProps = { path: string; markdown: boolean };

export default function TextPreview({ path, markdown }: TextPreviewProps): React.JSX.Element {
	const [text, setText] = useState<string | null>(null);
	const [error, setError] = useState('');
	useEffect(() => {
		let alive = true;
		setText(null);
		setError('');
		filesApi.readText(path).then(
			(value) => {
				if (alive) setText(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
			},
			(cause: unknown) => {
				if (alive) setError(cause instanceof Error ? cause.message : 'Preview failed.');
			},
		);
		return () => {
			alive = false;
		};
	}, [path]);
	if (error)
		return (
			<div className='ws-preview-status' role='alert'>
				{error}
			</div>
		);
	if (text === null)
		return (
			<div className='ws-preview-status' role='status'>
				<span className='spinner' aria-hidden='true' />
				Loading preview…
			</div>
		);
	return markdown ? (
		<div className='ws-preview-markdown'>
			<MarkdownText text={text} />
		</div>
	) : (
		<pre className='ws-preview-text' tabIndex={0}>
			{text || ' '}
		</pre>
	);
}
