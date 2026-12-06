import { Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import GlobalMenu from '../GlobalMenu/GlobalMenu';

export default function AppShell(): React.JSX.Element {
	const location = useLocation();
	const [authExpired, setAuthExpired] = useState(false);
	useEffect(() => {
		const handler = () => setAuthExpired(true);
		window.addEventListener('myforever:auth-required', handler);
		return () => window.removeEventListener('myforever:auth-required', handler);
	}, []);
	return (
		<div className='app-shell'>
			<header className='app-header'>
				<a className='brand' href='/admin'>
					<span className='brand-mark'>M</span>MyForever
				</a>
				<GlobalMenu />
			</header>
			{authExpired && (
				<div className='auth-expired' role='alert'>
					Session expired. Reload to sign in again.{' '}
					<button className='button' onClick={() => window.location.reload()}>
						Reload
					</button>
				</div>
			)}
			<main className='app-main' key={location.pathname + location.search}>
				<Outlet />
			</main>
		</div>
	);
}
