import PreviewNotice from './components/PreviewNotice';
import { DashboardContext } from './context';
import useDashboard from './useDashboard';
export default function Dashboard(): React.JSX.Element {
	const value = useDashboard();
	return (
		<DashboardContext.Provider value={value}>
			<header className='topbar'>
				<div className='container nav'>
					<a className='brand' href='/'>
						MyFile <small>Admin Preview</small>
					</a>
					<a className='button' href='/'>
						Home
					</a>
				</div>
			</header>
			<PreviewNotice />
		</DashboardContext.Provider>
	);
}
