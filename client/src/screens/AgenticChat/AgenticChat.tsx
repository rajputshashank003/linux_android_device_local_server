import { AgenticContext } from './context';
import useAgenticChat from './useAgenticChat';
import AgenticPanel from './components/AgenticPanel';
export default function AgenticChat(): React.JSX.Element {
	const value = useAgenticChat();
	return (
		<AgenticContext.Provider value={value}>
			<AgenticPanel />
		</AgenticContext.Provider>
	);
}
