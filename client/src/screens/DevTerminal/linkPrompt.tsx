import toast from 'react-hot-toast';

import { open_link } from './terminalLinks';

const TOAST_ID = 'terminal-link';

/** Touch screens: a tapped terminal link asks before it opens (the link may come from an untrusted program). */
export const ask_open_link = (url: string): void => {
	let host = url;
	try {
		host = new URL(url).host;
	} catch {
		// keep the raw URL
	}
	const open = () => {
		toast.dismiss(TOAST_ID);
		open_link(url);
	};
	const cancel = () => toast.dismiss(TOAST_ID);
	toast(
		<span className='term-link-toast'>
			<span>
				Open <strong>{host}</strong>?
			</span>
			<button type='button' className='button sm primary' onClick={open}>
				Open
			</button>
			<button type='button' className='button sm ghost' onClick={cancel}>
				Cancel
			</button>
		</span>,
		{ id: TOAST_ID, duration: 8000 },
	);
};
