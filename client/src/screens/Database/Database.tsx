import { DatabaseContext } from './context';
import useDatabase from './useDatabase';
import DatabasePanel from './components/DatabasePanel';
export default function Database(): React.JSX.Element {
	const value = useDatabase();
	return (
		<DatabaseContext.Provider value={value}>
			<DatabasePanel />
		</DatabaseContext.Provider>
	);
}
