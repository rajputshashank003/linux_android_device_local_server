import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ThemeProvider } from './context/ThemeContext';
import { CapabilitiesProvider } from './context/CapabilitiesContext';
import { DialogProvider } from './components/Dialog/DialogContext';
import AppShell from './components/AppShell/AppShell';
import TooltipLayer from './components/Tooltip/TooltipLayer';
import HostingOverview from './screens/HostingOverview/HostingOverview';
import HostingNew from './screens/HostingNew/HostingNew';
import HostingExisting from './screens/HostingExisting/HostingExisting';
import HostingDetails from './screens/HostingDetails/HostingDetails';
import Workspace from './screens/Workspace/Workspace';
import DevTerminal from './screens/DevTerminal/DevTerminal';
import AgenticChat from './screens/AgenticChat/AgenticChat';
/** Screen routes, shared by the page and by the tool side panel (which renders them in its own MemoryRouter). */
const SCREEN_ROUTES = (
	<>
		<Route path='/admin' element={<Workspace />} />
		<Route path='/admin/login' element={<Workspace />} />
		<Route path='/agentic' element={<AgenticChat />} />
		<Route path='/host' element={<HostingOverview />} />
		<Route path='/host/new' element={<HostingNew />} />
		<Route path='/host/existing' element={<HostingExisting />} />
		<Route path='/deployed/:id' element={<HostingDetails />} />
		<Route path='/dev' element={<DevTerminal />} />
	</>
);
function RootRoute(): React.JSX.Element {
	const location = useLocation();
	return <Navigate to={new URLSearchParams(location.search).get('view') === 'agentic' ? '/agentic' : '/admin'} replace />;
}
export default function App(): React.JSX.Element {
	return (
		<ThemeProvider>
			<TooltipLayer />
			<CapabilitiesProvider>
				<DialogProvider>
					<BrowserRouter>
						<Routes>
							<Route element={<AppShell panelRoutes={SCREEN_ROUTES} />}>
								<Route path='/' element={<RootRoute />} />
								{SCREEN_ROUTES}
								<Route path='*' element={<Navigate to='/admin' replace />} />
							</Route>
						</Routes>
					</BrowserRouter>
					<Toaster position='bottom-right' toastOptions={{ className: 'toast' }} />
				</DialogProvider>
			</CapabilitiesProvider>
		</ThemeProvider>
	);
}
