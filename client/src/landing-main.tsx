import React from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from './context/ThemeContext';
import Landing from './screens/Landing/Landing';
import TooltipLayer from './components/Tooltip/TooltipLayer';
import './index.css';
const root = document.getElementById('root');
if (!root) throw new Error('MyForever root element is missing.');
createRoot(root).render(
	<React.StrictMode>
		<ThemeProvider>
			<TooltipLayer />
			<Landing />
		</ThemeProvider>
	</React.StrictMode>,
);
