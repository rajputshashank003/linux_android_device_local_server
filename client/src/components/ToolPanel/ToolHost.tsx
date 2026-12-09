import { useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CapabilitiesContext } from '../../context/CapabilitiesContext';
import { ThemeContext } from '../../context/ThemeContext';
import { DialogProvider } from '../Dialog/DialogContext';
import { EmbeddedContext } from './embedded';

type ToolHostProps = {
	initialPath: string;
	fallbackPath: string;
	routes: ReactNode;
	onPathChange: (path: string) => void;
};

function PathReporter({ onChange }: { onChange: (path: string) => void }): null {
	const location = useLocation();
	const path = `${location.pathname}${location.search}`;
	useEffect(() => onChange(path), [onChange, path]);
	return null;
}

/**
 * Renders a screen in its own React root with its own MemoryRouter, so router screens (Workspace, Hosting)
 * work next to the page's BrowserRouter without nesting routers. Theme and capabilities are bridged from
 * the main tree (no second fetch, theme toggles follow); dialogs get their own provider; toasts use the
 * global Toaster. Remount it (change its key) to switch tools; resizing never remounts it.
 */
export default function ToolHost({ initialPath, fallbackPath, routes, onPathChange }: ToolHostProps): React.JSX.Element {
	const containerRef = useRef<HTMLDivElement>(null);
	const rootRef = useRef<Root | null>(null);
	const theme = useContext(ThemeContext);
	const capabilities = useContext(CapabilitiesContext);
	const initial = useRef(initialPath);
	const fallback = useRef(fallbackPath);
	const report = useRef(onPathChange);
	report.current = onPathChange;
	const forward = useRef((path: string) => report.current(path)).current;

	useLayoutEffect(() => {
		const container = containerRef.current;
		if (!container) return;
		// A fresh element per mount: StrictMode re-runs this effect, and a container may only hold one root.
		const host = document.createElement('div');
		host.className = 'tool-host-root';
		container.appendChild(host);
		const root = createRoot(host);
		rootRef.current = root;
		return () => {
			rootRef.current = null;
			host.remove();
			// Unmounting a root synchronously while React is rendering the parent is not allowed.
			window.setTimeout(() => root.unmount(), 0);
		};
	}, []);

	useLayoutEffect(() => {
		rootRef.current?.render(
			<EmbeddedContext.Provider value={true}>
				<ThemeContext.Provider value={theme}>
					<CapabilitiesContext.Provider value={capabilities}>
						<DialogProvider>
							<MemoryRouter initialEntries={[initial.current]}>
								<PathReporter onChange={forward} />
								<Routes>
									{routes}
									<Route path='*' element={<Navigate to={fallback.current} replace />} />
								</Routes>
							</MemoryRouter>
						</DialogProvider>
					</CapabilitiesContext.Provider>
				</ThemeContext.Provider>
			</EmbeddedContext.Provider>,
		);
	}, [capabilities, forward, routes, theme]);

	return <div ref={containerRef} className='tool-host' />;
}
