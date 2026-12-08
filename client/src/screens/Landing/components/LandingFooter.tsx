import BrandMark from '../../../components/BrandMark/BrandMark';
import { REPOSITORY_URL } from '../../../constants';

export default function LandingFooter(): React.JSX.Element {
	const year = new Date().getFullYear();
	return (
		<footer className='land-footer'>
			<div className='land-wrap land-footer-inner'>
				<div className='land-footer-brand'>
					<a className='land-brand' href='#home' aria-label='Back to top'>
						<BrandMark size={22} />
						<span>MyFile</span>
					</a>
					<small>© {year} MyFile · Personal file workspace that runs on hardware you control.</small>
				</div>
				<nav className='land-footer-links' aria-label='Footer'>
					<a href='#about'>About</a>
					<a href='#features'>Features</a>
					<a href={REPOSITORY_URL} target='_blank' rel='noopener noreferrer'>
						GitHub
					</a>
					<a href='/admin'>Admin Login</a>
				</nav>
			</div>
		</footer>
	);
}
