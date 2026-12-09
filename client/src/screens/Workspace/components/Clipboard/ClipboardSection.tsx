import useClipboard from '../../hooks/useClipboard';
import useClipboardLibrary from '../../hooks/useClipboardLibrary';
import ClipboardEditor from './ClipboardEditor';
import ClipboardLibrary from './ClipboardLibrary';
import './Clipboard.css';

/** One shared text box for every signed-in device (legacy Shared Clipboard) plus its saved library. */
export default function ClipboardSection(): React.JSX.Element {
	// The library refreshes right after a save; the editor receives entries restored from the library.
	const library = useClipboardLibrary({ onRestore: (text) => clip.restoreText(text) });
	const clip = useClipboard({ onSaved: () => void library.refresh() });
	return (
		<div className='ws-clipboard-layout'>
			<ClipboardEditor clip={clip} />
			<ClipboardLibrary library={library} />
		</div>
	);
}
