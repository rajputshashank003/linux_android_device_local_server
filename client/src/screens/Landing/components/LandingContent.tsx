import { ArrowRight, FolderOpen, Moon, Sun } from 'lucide-react';
import { useLandingContext } from '../context';
export default function LandingContent(): React.JSX.Element {
	const { githubUrl, toggleTheme, isDark } = useLandingContext();
	return (
		<>
			<header className='topbar'>
				<div className='container nav'>
					<a className='brand' href='#top' aria-label='MyFile home'>
						<span className='brand-mark' aria-hidden='true'>
							<FolderOpen size={21} />
						</span>
						MyFile
					</a>
					<nav className='nav-links' aria-label='Main navigation'>
						<a href='#top'>Home</a>
						<a href='#features'>Features</a>
						<a href='#about'>About</a>
					</nav>
					<div className='nav-actions'>
						<button className='button' type='button' aria-label='Toggle theme' onClick={toggleTheme}>
							{isDark ? <Sun size={17} /> : <Moon size={17} />}
						</button>
						<a className='button' href={githubUrl}>
							GitHub
						</a>
						<a className='button button-primary' href='/admin'>
							Admin Login
						</a>
					</div>
				</div>
			</header>
			<main id='top'>
				<section className='hero'>
					<div className='container hero-grid'>
						<div>
							<span className='eyebrow'>
								<span aria-hidden='true'>●</span> Your private workspace
							</span>
							<h1>
								Your files,
								<br />
								<span>in your hands.</span>
							</h1>
							<p className='hero-copy'>A personal, self-hosted workspace for managing and working with your files on your own devices.</p>
							<div className='hero-actions'>
								<a className='button button-primary' href='/admin'>
									Get started <ArrowRight size={17} />
								</a>
								<a className='button' href={githubUrl}>
									View on GitHub
								</a>
							</div>
							<p className='preview-note'>Built for private, self-managed use.</p>
						</div>
						<div className='preview-wrap' aria-label='Illustration of the MyFile file manager'>
							<div className='preview-window'>
								<div className='preview-top'>
									<i>●</i>
									<i>●</i>
									<i>●</i>
									<span className='preview-label'>MyFile workspace</span>
								</div>
								<div className='preview-body'>
									<aside className='preview-side'>
										<div className='active'>Files</div>
										<div>Recent</div>
										<div>Folders</div>
									</aside>
									<div className='preview-content'>
										<strong>Your workspace</strong>
										<div className='file-row'>📁 Documents</div>
										<div className='file-row'>📁 Projects</div>
										<div className='file-row'>📄 Notes.md</div>
										<p className='preview-note'>A simple view of your private files.</p>
									</div>
								</div>
							</div>
						</div>
					</div>
				</section>
				<section className='container' id='features'>
					<div className='preview-banner'>
						<h2>Made for your own files</h2>
						<p className='preview-note'>MyFile keeps your everyday file workspace on infrastructure you control.</p>
					</div>
				</section>
				<section className='container about' id='about'>
					<h2>About MyFile</h2>
					<p className='preview-note'>An open source personal workspace designed to run on your own hardware.</p>
				</section>
			</main>
			<footer>
				<div className='container'>
					© {new Date().getFullYear()} MyFile · <a href={githubUrl}>Project on GitHub</a>
				</div>
			</footer>
		</>
	);
}
