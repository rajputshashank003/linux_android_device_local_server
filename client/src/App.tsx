import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ThemeProvider } from './context/ThemeContext';
import Dashboard from './screens/Dashboard/Dashboard';

export default function App(): React.JSX.Element {
	return (
		<ThemeProvider>
			<BrowserRouter>
				<Routes>
					<Route path='*' element={<Dashboard />} />
				</Routes>
			</BrowserRouter>
			<Toaster position='bottom-right' />
		</ThemeProvider>
	);
}
