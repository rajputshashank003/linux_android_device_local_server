import FeatureBento from './components/FeatureBento';
import GithubSection from './components/GithubSection';
import LandingFooter from './components/LandingFooter';
import LandingHeader from './components/LandingHeader';
import LandingHero from './components/LandingHero';
import Principles from './components/Principles';
import './Landing.css';

export default function Landing(): React.JSX.Element {
	return (
		<div className='land'>
			<a className='land-skip' href='#features'>
				Skip to content
			</a>
			<LandingHeader />
			<main>
				<LandingHero />
				<FeatureBento />
				<Principles />
				<GithubSection />
			</main>
			<LandingFooter />
		</div>
	);
}
