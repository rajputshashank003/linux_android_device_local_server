import { ArrowRight, Github } from 'lucide-react';
import { REPOSITORY_URL } from '../../../constants';
import InstallSnippet from './InstallSnippet';
import ProductPreview from './ProductPreview';

export default function LandingHero(): React.JSX.Element {
	return (
		<section className='land-hero' id='home' aria-labelledby='land-hero-title'>
			<div className='land-hero-texture' aria-hidden='true' />
			<div className='land-wrap land-hero-inner'>
				<span className='land-pill'>
					<span className='land-pill-dot' aria-hidden='true' />
					<span>
						Open source<span className='land-pill-extra'> · Self-hosted</span> · Runs on Android
					</span>
				</span>
				<h1 className='land-title' id='land-hero-title'>
					Your files, in your <span className='land-accent'>hands.</span>
				</h1>
				<p className='land-lede'>
					A private, self-managed space to organize files, preview documents and get help from AI, running on a phone, laptop or server you
					control.
				</p>
				<div className='land-cta-row'>
					<a className='button primary lg land-cta' href='/home'>
						Open workspace
						<ArrowRight aria-hidden='true' />
					</a>
					<a className='button lg land-cta' href={REPOSITORY_URL} target='_blank' rel='noopener noreferrer'>
						<Github aria-hidden='true' />
						View on GitHub
					</a>
				</div>
				<InstallSnippet />
				<p className='land-hero-note'>Private access stays behind the server’s own sign-in.</p>
			</div>
			<div className='land-wrap land-preview-stage'>
				<div className='land-glow' aria-hidden='true' />
				<ProductPreview />
			</div>
		</section>
	);
}
