import { ArrowUpRight, LayoutGrid, Server, Sparkles, TerminalSquare } from 'lucide-react';
import AppLink from '../../../components/AppShell/AppLink';
import { useFeatures } from '../../../context/CapabilitiesContext';
import type { Deployment } from '../../../utils/api_request/hosting';
import type { TerminalSession } from '../../../utils/api_request/terminal';

type LaunchGridProps = {
	sessions: TerminalSession[] | null;
	apps: Deployment[] | null;
};

const FEATURES = ['devTerminal', 'hosting'] as const;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Live summary for each area: what is running there right now. */
export const terminal_summary = (sessions: TerminalSession[] | null): string => {
	if (!sessions) return 'Shells on this device';
	const running = sessions.filter((session) => session.state !== 'exited').length;
	return running ? `${plural(running, 'shell', 'shells')} running` : 'No shells running';
};

export const hosting_summary = (apps: Deployment[] | null): string => {
	if (!apps) return 'Deploy and run apps';
	if (!apps.length) return 'No apps yet';
	const running = apps.filter((app) => app.status === 'running').length;
	return `${running} of ${plural(apps.length, 'app', 'apps')} running`;
};

/** Mouse only: the card under the pointer gets a soft light that follows it (one style write per frame). */
const follow_pointer = (event: React.PointerEvent<HTMLUListElement>) => {
	if (event.pointerType !== 'mouse') return;
	const card = (event.target as Element).closest<HTMLElement>('.home-card');
	if (!card) return;
	const { clientX, clientY } = event;
	window.requestAnimationFrame(() => {
		const box = card.getBoundingClientRect();
		card.style.setProperty('--spot-x', `${clientX - box.left}px`);
		card.style.setProperty('--spot-y', `${clientY - box.top}px`);
	});
};

/** The four areas as large, glassy launch cards. */
export default function LaunchGrid({ sessions, apps }: LaunchGridProps): React.JSX.Element {
	const features = useFeatures(FEATURES);
	const cards = [
		{ href: '/admin', title: 'Tools', text: 'Files, clipboard, logs, health and more', icon: LayoutGrid, tone: 'green', show: true },
		{ href: '/agentic', title: 'Agentic', text: 'Chat with a private or cloud model', icon: Sparkles, tone: 'violet', show: true },
		{ href: '/dev', title: 'Terminal', text: terminal_summary(sessions), icon: TerminalSquare, tone: 'amber', show: features.devTerminal },
		{ href: '/host', title: 'Hosting', text: hosting_summary(apps), icon: Server, tone: 'blue', show: features.hosting },
	].filter((card) => card.show);
	return (
		<ul className='home-launch' aria-label='Open an area' onPointerMove={follow_pointer}>
			{cards.map(({ href, title, text, icon: Icon, tone }) => (
				<li key={href}>
					<AppLink href={href} className='home-card' label={`${title}: ${text}`}>
						<span className='home-card-icon' data-tone={tone}>
							<Icon aria-hidden='true' />
						</span>
						<span className='home-card-title'>{title}</span>
						<span className='home-card-text'>{text}</span>
						<ArrowUpRight className='home-card-arrow' aria-hidden='true' />
					</AppLink>
				</li>
			))}
		</ul>
	);
}
