import { HostContext } from '../HostingOverview/context';
import useHostingOverview from './useHostingOverview';
import HostingPanel from '../HostingOverview/components/HostingPanel';
export default function HostingOverview(): React.JSX.Element {
	const value = useHostingOverview();
	return (
		<HostContext.Provider value={value}>
			<HostingPanel />
		</HostContext.Provider>
	);
}
