import { ArrowRight, CheckCircle2, Radar } from 'lucide-react';
import AppLink from '../../../components/AppShell/AppLink';
import type { Insight } from '../helpers';

type DeviceBriefProps = {
	insights: Insight[];
	loaded: boolean;
};

/** "What needs you": a short list built from the same live status the page shows, problems first. */
export default function DeviceBrief({ insights, loaded }: DeviceBriefProps): React.JSX.Element {
	return (
		<section className='home-panel home-brief' aria-labelledby='home-brief-title'>
			<header className='home-panel-head'>
				<h2 id='home-brief-title'>
					<Radar aria-hidden='true' />
					Device brief
				</h2>
				<span className='home-live' aria-label='Live, refreshed every 20 seconds' data-tooltip='Refreshed every 20 seconds'>
					<span className='home-live-dot' aria-hidden='true' />
					Live
				</span>
			</header>
			{!loaded ? (
				<ul className='home-brief-list' aria-busy='true' aria-label='Checking the device'>
					<li className='home-clip-skeleton' aria-hidden='true' />
					<li className='home-clip-skeleton' aria-hidden='true' />
				</ul>
			) : insights.length ? (
				<ul className='home-brief-list'>
					{insights.map(({ key, tone, title, text, action }) => (
						<li key={key} className='home-insight' data-tone={tone}>
							<span className='home-insight-dot' aria-hidden='true' />
							<div className='home-insight-text'>
								<strong>{title}</strong>
								<span>{text}</span>
							</div>
							<AppLink href={action.href} className='home-insight-action' label={`${action.label}: ${title}`}>
								<span>{action.label}</span>
								<ArrowRight aria-hidden='true' />
							</AppLink>
						</li>
					))}
				</ul>
			) : (
				<p className='home-brief-clear'>
					<CheckCircle2 aria-hidden='true' />
					Everything looks healthy. Nothing needs you right now.
				</p>
			)}
		</section>
	);
}
