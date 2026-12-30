import { useMemo } from 'react';
import { useFeature } from '../../context/CapabilitiesContext';
import AskBar from './components/AskBar';
import DeviceBrief from './components/DeviceBrief';
import LaunchGrid from './components/LaunchGrid';
import QuickActions from './components/QuickActions';
import RecentClips from './components/RecentClips';
import StatusStrip from './components/StatusStrip';
import { greeting_for, insights_for } from './helpers';
import useHomeData from './useHomeData';
import './Home.css';

/**
 * Signed-in home: greeting, the agent's "Ask" bar, live device status, the four areas, a brief of what needs
 * attention, recent clipboard and quick actions.
 */
export default function Home(): React.JSX.Element {
	const { health, sessions, apps, clips, cron, loaded, clipsFailed, refresh } = useHomeData();
	const clipboard = useFeature('clipboard');
	const now = useMemo(() => new Date(), []);
	const date = useMemo(() => now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), [now]);
	const insights = useMemo(() => insights_for({ health, sessions, apps, cron }), [health, sessions, apps, cron]);
	return (
		<div className='home'>
			{/* Fixed behind the whole screen, header included: the header's thin glass shows it instead of a black strip. */}
			<div className='home-aurora' aria-hidden='true'>
				<span />
				<span />
				<span />
			</div>
			<header className='home-hero'>
				<p className='eyebrow'>{date}</p>
				<h1>{greeting_for(now.getHours())}</h1>
				<p className='home-lead'>What should your device do next?</p>
				<AskBar />
				<StatusStrip health={health} loaded={loaded} />
			</header>
			<LaunchGrid sessions={sessions} apps={apps} />
			<div className='home-row'>
				<DeviceBrief insights={insights} loaded={loaded} />
				<QuickActions />
			</div>
			{clipboard && <RecentClips clips={clips} loading={!loaded} failed={clipsFailed} onRetry={refresh} />}
		</div>
	);
}
