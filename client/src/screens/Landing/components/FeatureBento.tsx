import { FEATURES } from '../helpers';

export default function FeatureBento(): React.JSX.Element {
	return (
		<section className='land-section' id='features' aria-labelledby='land-features-title'>
			<div className='land-wrap'>
				<div className='land-section-head'>
					<span className='land-kicker'>What you can do</span>
					<h2 id='land-features-title'>A practical workspace for your files</h2>
					<p>Everything you need to organize, understand and reach your personal files, in one self-hosted app.</p>
				</div>
				<ul className='land-bento'>
					{FEATURES.map((feature) => (
						<li key={feature.title} className={feature.size ? `land-card is-${feature.size}` : 'land-card'}>
							<span className='land-card-icon' aria-hidden='true'>
								<feature.icon />
							</span>
							<div className='land-card-text'>
								<h3>{feature.title}</h3>
								<p>{feature.body}</p>
							</div>
							{feature.tags ? (
								<ul className='land-tags' aria-label={`${feature.title} highlights`}>
									{feature.tags.map((tag) => (
										<li key={tag}>{tag}</li>
									))}
								</ul>
							) : null}
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}
