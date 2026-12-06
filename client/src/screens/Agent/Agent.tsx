import { AgentContext } from './context';
import useAgent from './useAgent';
import AgentPanel from './components/AgentPanel';
export default function Agent(): React.JSX.Element {
	const value = useAgent();
	return (
		<AgentContext.Provider value={value}>
			<AgentPanel />
		</AgentContext.Provider>
	);
}
