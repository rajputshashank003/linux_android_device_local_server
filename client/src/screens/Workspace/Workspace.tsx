import { WorkspaceContext } from './context';
import useWorkspace from './useWorkspace';
import WorkspacePanel from './components/WorkspacePanel';
export default function Workspace({ section }: { section?: string }): React.JSX.Element {
	const value = useWorkspace(section);
	return (
		<WorkspaceContext.Provider value={value}>
			<WorkspacePanel />
		</WorkspaceContext.Provider>
	);
}
