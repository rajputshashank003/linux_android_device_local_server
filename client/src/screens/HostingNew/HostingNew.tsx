import { HostContext } from '../HostingOverview/context';
import useHostingNew from './useHostingNew';
import HostingPanel from '../HostingOverview/components/HostingPanel';
export default function HostingNew(): React.JSX.Element {
	const value = useHostingNew();
	return (
		<HostContext.Provider value={value}>
			<HostingPanel />
		</HostContext.Provider>
	);
}
