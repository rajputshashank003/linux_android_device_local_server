import { useMemo } from 'react';
import { splitMatches } from '../../helpers/clipboard';

type Props = {
	text: string;
	query: string;
};

/** Text with case-insensitive matches of `query` wrapped in <mark>. */
export default function Highlight({ text, query }: Props): React.JSX.Element {
	const parts = useMemo(() => splitMatches(text, query), [text, query]);
	return (
		<>
			{parts.map((part, index) =>
				part.match ? (
					<mark key={index} className='ws-clip-mark'>
						{part.text}
					</mark>
				) : (
					part.text
				),
			)}
		</>
	);
}
