import { AgentContext, useAgentContext } from './context';
import useAgent from './useAgent';
import FilePicker from './components/FilePicker';
import ModelCard from './components/ModelCard';
import LocalModelCard from './components/LocalModelCard';
import AskPanel from './components/AskPanel';
import LogsModal from './components/LogsModal';
import './Agent.css';

function AgentLayout(): React.JSX.Element {
	const { provider, features, localModel } = useAgentContext();
	return (
		<div className='agent-layout'>
			<FilePicker />
			<div className='agent-main'>
				<ModelCard />
				{provider === 'local' && features.localAI && <LocalModelCard />}
				<AskPanel />
			</div>
			{localModel.logs && <LogsModal />}
		</div>
	);
}

/** Workspace "Agent" section: shared-file Q&A over OpenRouter or a local model. Rendered under the Workspace h1. */
export default function Agent(): React.JSX.Element {
	const value = useAgent();
	return (
		<AgentContext.Provider value={value}>
			<AgentLayout />
		</AgentContext.Provider>
	);
}
