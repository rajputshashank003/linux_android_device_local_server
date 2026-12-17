import { ArrowRight, Github, Star } from 'lucide-react';
import BrandMark from '../../../components/BrandMark/BrandMark';
import { REPOSITORY_URL } from '../../../constants';
import ThemeToggle from '../../../components/ThemeToggle/ThemeToggle';
import { NAV_LINKS } from '../helpers';

export default function LandingHeader(): React.JSX.Element {
	return (
		<header className='land-header'>
			<div className='land-wrap land-header-inner'>
				<a className='land-brand' href='#home' aria-label='YouNode home'>
					<BrandMark size={26} />
					<span>YouNode</span>
				</a>
				<nav className='land-nav' aria-label='Page sections'>
					{NAV_LINKS.map((link) => (
						<a key={link.href} href={link.href}>
							{link.label}
						</a>
					))}
				</nav>
				<div className='land-header-actions'>
					<a
						className='button ghost land-gh-button'
						href={REPOSITORY_URL}
						target='_blank'
						rel='noopener noreferrer'
						aria-label='Star YouNode on GitHub (opens in a new tab)'>
						<Github aria-hidden='true' />
						<span className='land-gh-label'>GitHub</span>
						<Star aria-hidden='true' className='land-gh-star' />
					</a>
					<ThemeToggle />
					<a className='button primary land-header-cta' href='/home'>
						Open workspace
						<ArrowRight aria-hidden='true' />
					</a>
				</div>
			</div>
		</header>
	);
}
