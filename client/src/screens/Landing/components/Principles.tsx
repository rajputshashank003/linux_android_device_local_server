import { PRINCIPLES, padIndex } from '../helpers';

export default function Principles(): React.JSX.Element {
	return (
		<section className='land-section land-about' id='about' aria-labelledby='land-about-title'>
			<div className='land-wrap'>
				<div className='land-section-head'>
					<span className='land-kicker'>Built for ownership</span>
					<h2 id='land-about-title'>Your workspace, on infrastructure you control.</h2>
					<p>
						YouNode runs on the owner’s own machine. This page is only an introduction; file access and administration stay behind the
						server’s existing authentication.
					</p>
				</div>
				<ol className='land-principles'>
					{PRINCIPLES.map((principle, index) => (
						<li key={principle.title} className='land-principle'>
							<span className='land-principle-index' aria-hidden='true'>
								{padIndex(index)}
							</span>
							<h3>{principle.title}</h3>
							<p>{principle.body}</p>
						</li>
					))}
				</ol>
			</div>
		</section>
	);
}
