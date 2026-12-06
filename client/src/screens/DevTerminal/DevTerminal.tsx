import { DevContext } from './context';
import useDevTerminal from './useDevTerminal';
import TerminalPanel from './components/TerminalPanel';
export default function DevTerminal(): React.JSX.Element {
	const value = useDevTerminal();
	return (
		<DevContext.Provider value={value}>
			<TerminalPanel />
		</DevContext.Provider>
	);
}
