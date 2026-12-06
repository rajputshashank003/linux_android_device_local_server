import { HostContext } from '../HostingOverview/context';
import useHostingExisting from './useHostingExisting';
import HostingPanel from '../HostingOverview/components/HostingPanel';
export default function HostingExisting(): React.JSX.Element {
	const value = useHostingExisting();
	return (
		<HostContext.Provider value={value}>
			<HostingPanel />
		</HostContext.Provider>
	);
}
