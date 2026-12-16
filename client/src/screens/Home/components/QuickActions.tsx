import { MessageSquarePlus, Plus, Rocket, Upload } from 'lucide-react';
import AppLink from '../../../components/AppShell/AppLink';
import { useFeatures } from '../../../context/CapabilitiesContext';

const FEATURES = ['devTerminal', 'hosting', 'management'] as const;

/** The things people come here to do most, one tap each. */
export default function QuickActions(): React.JSX.Element {
	const features = useFeatures(FEATURES);
	const actions = [
		{ href: '/admin', label: 'Upload files', icon: Upload, show: features.management },
		{ href: '/agentic', label: 'New chat', icon: MessageSquarePlus, show: true },
		{ href: '/dev', label: 'Open a shell', icon: Plus, show: features.devTerminal },
		{ href: '/host/new', label: 'Deploy an app', icon: Rocket, show: features.hosting },
	].filter((action) => action.show);
	return (
		<section className='home-panel' aria-labelledby='home-actions-title'>
			<header className='home-panel-head'>
				<h2 id='home-actions-title'>Quick actions</h2>
			</header>
			<ul className='home-actions'>
				{actions.map(({ href, label, icon: Icon }) => (
					<li key={label}>
						<AppLink href={href} className='home-action'>
							<Icon aria-hidden='true' />
							<span>{label}</span>
						</AppLink>
					</li>
				))}
			</ul>
		</section>
	);
}
