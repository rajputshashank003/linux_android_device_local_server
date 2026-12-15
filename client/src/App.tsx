import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ThemeProvider } from './context/ThemeContext';
import { CapabilitiesProvider } from './context/CapabilitiesContext';
import { DialogProvider } from './components/Dialog/DialogContext';
import AppShell from './components/AppShell/AppShell';
import TooltipLayer from './components/Tooltip/TooltipLayer';
import Workspace from './screens/Workspace/Workspace';
import { AgenticChat, DevTerminal, Home, HostingDetails, HostingExisting, HostingNew, HostingOverview } from './routes/lazy_pages';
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
								<Route path='/home' element={<Home />} />
								{SCREEN_ROUTES}
								<Route path='*' element={<Navigate to='/admin' replace />} />
							</Route>
						</Routes>
					</BrowserRouter>
					<Toaster position='bottom-right' containerClassName='app-toaster' toastOptions={{ className: 'toast' }} />
				</DialogProvider>
			</CapabilitiesProvider>
		</ThemeProvider>
	);
}
