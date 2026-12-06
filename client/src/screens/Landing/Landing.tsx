import { LandingContext } from './context';
import useLanding from './useLanding';
import LandingContent from './components/LandingContent';
export default function Landing(): React.JSX.Element {
	const value = useLanding();
	return (
		<LandingContext.Provider value={value}>
			<LandingContent />
		</LandingContext.Provider>
	);
}
