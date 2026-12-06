import { HostContext } from '../HostingOverview/context';
import useHostingDetails from './useHostingDetails';
import HostingPanel from '../HostingOverview/components/HostingPanel';
export default function HostingDetails(): React.JSX.Element {
	const value = useHostingDetails();
	return (
		<HostContext.Provider value={value}>
			<HostingPanel />
		</HostContext.Provider>
	);
}
