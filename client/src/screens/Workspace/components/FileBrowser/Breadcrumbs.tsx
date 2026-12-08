import { ChevronRight, House } from 'lucide-react';
import { crumbsOf } from '../../helpers/files';

type BreadcrumbsProps = {
	path: string;
	onOpen: (path: string) => void;

	label?: string;
};

export default function Breadcrumbs({ path, onOpen, label = 'Folder path' }: BreadcrumbsProps): React.JSX.Element {
	const crumbs = crumbsOf(path);
	const openRoot = () => onOpen('');
	return (
		<nav className='ws-crumbs' aria-label={label}>
			<ol>
				<li>
					<button type='button' className='ws-crumb' onClick={openRoot} aria-current={crumbs.length ? undefined : 'location'}>
						<House aria-hidden='true' />
						Shared
					</button>
				</li>
				{crumbs.map((crumb, index) => {
					const last = index === crumbs.length - 1;
					const open = () => onOpen(crumb.path);
					return (
						<li key={crumb.path}>
							<ChevronRight className='ws-crumb-sep' aria-hidden='true' />
							<button type='button' className='ws-crumb' onClick={open} aria-current={last ? 'location' : undefined}>
								{crumb.name}
							</button>
						</li>
					);
				})}
			</ol>
		</nav>
	);
}
