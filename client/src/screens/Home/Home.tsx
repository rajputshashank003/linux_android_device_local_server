import { useMemo } from 'react';
import { useFeature } from '../../context/CapabilitiesContext';
import LaunchGrid from './components/LaunchGrid';
import QuickActions from './components/QuickActions';
import RecentClips from './components/RecentClips';
import StatusStrip from './components/StatusStrip';
import { greeting_for } from './helpers';
import useHomeData from './useHomeData';
import './Home.css';

/** Signed-in home: greeting, live device status, the four areas, recent clipboard and quick actions. */
export default function Home(): React.JSX.Element {
	const { health, sessions, apps, clips, loaded, clipsFailed, refresh } = useHomeData();
	const clipboard = useFeature('clipboard');
	const now = useMemo(() => new Date(), []);
	const date = useMemo(() => now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), [now]);
	return (
		<div className='home'>
			<div className='home-glow' aria-hidden='true' />
			<header className='home-hero'>
				<p className='eyebrow'>{date}</p>
				<h1>{greeting_for(now.getHours())}</h1>
				<p className='home-lead'>Your device, files and apps — one tap away.</p>
				<StatusStrip health={health} loaded={loaded} />
			</header>
			<LaunchGrid sessions={sessions} apps={apps} />
			<div className='home-row'>
				{clipboard && <RecentClips clips={clips} loading={!loaded} failed={clipsFailed} onRetry={refresh} />}
				<QuickActions />
			</div>
		</div>
	);
}
