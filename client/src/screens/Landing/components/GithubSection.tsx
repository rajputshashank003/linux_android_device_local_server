import { ArrowUpRight, Github } from 'lucide-react';
import { REPOSITORY_URL } from '../../../constants';
import { REPO_FACTS, REPOSITORY_SLUG } from '../helpers';

export default function GithubSection(): React.JSX.Element {
	return (
		<section className='land-section' id='github' aria-labelledby='land-github-title'>
			<div className='land-wrap'>
				<div className='land-gh-card'>
					<div className='land-gh-copy'>
						<span className='land-kicker'>Built in the open</span>
						<h2 id='land-github-title'>Explore YouNode on GitHub</h2>
						<p>Read the source, follow development, open an issue or contribute a change.</p>
						<span className='land-repo'>
							<Github aria-hidden='true' />
							{REPOSITORY_SLUG}
						</span>
						<div className='land-cta-row'>
							<a className='button primary lg' href={REPOSITORY_URL} target='_blank' rel='noopener noreferrer'>
								View repository
								<ArrowUpRight aria-hidden='true' />
							</a>
						</div>
					</div>
					<dl className='land-facts'>
						{REPO_FACTS.map((fact) => (
							<div key={fact.label} className='land-fact'>
								<dt>{fact.label}</dt>
								<dd>{fact.value}</dd>
							</div>
						))}
					</dl>
				</div>
			</div>
		</section>
	);
}
