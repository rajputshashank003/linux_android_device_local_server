import { FileText, Folder, Image, MessagesSquare, Search, Terminal } from 'lucide-react';

const SIDEBAR = [
	{ label: 'Files', icon: Folder, active: true },
	{ label: 'Agentic', icon: MessagesSquare },
	{ label: 'Terminal', icon: Terminal },
];

const ROWS = [
	{ name: 'Projects', kind: 'Folder', size: '—', icon: Folder },
	{ name: 'Project notes.pdf', kind: 'PDF', size: '2.4 MB', icon: FileText },
	{ name: 'Trip photo.jpg', kind: 'Image', size: '840 KB', icon: Image },
	{ name: 'Ideas.md', kind: 'Markdown', size: '12 KB', icon: FileText },
];

/** Decorative, static illustration of the workspace. Exposed to assistive tech as a single image. */
export default function ProductPreview(): React.JSX.Element {
	return (
		<div className='land-window' role='img' aria-label='Illustration of the MyFile workspace with files and a terminal'>
			<div className='land-window-bar' aria-hidden='true'>
				<span className='land-window-dots'>
					<i />
					<i />
					<i />
				</span>
				<span className='land-window-url'>127.0.0.1:8000/admin</span>
			</div>
			<div className='land-window-body' aria-hidden='true'>
				<aside className='land-window-side'>
					<span className='land-window-label'>Workspace</span>
					{SIDEBAR.map((item) => (
						<span key={item.label} className={item.active ? 'land-side-item is-active' : 'land-side-item'}>
							<item.icon />
							{item.label}
						</span>
					))}
				</aside>
				<div className='land-window-main'>
					<div className='land-window-toolbar'>
						<span className='land-crumbs'>
							shared <b>/</b> home
						</span>
						<span className='land-search'>
							<Search />
							Search files
							<kbd className='kbd'>/</kbd>
						</span>
					</div>
					<div className='land-rows'>
						{ROWS.map((row) => (
							<div key={row.name} className='land-row'>
								<span className='land-row-icon'>
									<row.icon />
								</span>
								<span className='land-row-name'>{row.name}</span>
								<span className='land-row-kind'>{row.kind}</span>
								<span className='land-row-size'>{row.size}</span>
							</div>
						))}
					</div>
					<div className='land-term'>
						<div>
							<span className='land-term-prompt'>~/myforever $</span> bash run_myforever.sh
						</div>
						<div className='land-term-out'>
							<span className='land-term-ok'>●</span> serving shared/ on port 8000
						</div>
						<div>
							<span className='land-term-prompt'>~/myforever $</span>
							<span className='land-caret' />
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
