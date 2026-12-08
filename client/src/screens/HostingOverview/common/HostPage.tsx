import type { ReactNode } from 'react';
import { HostNav } from './components';
import '../Hosting.css';

type Props = {
	title: string;
	description: ReactNode;
	children: ReactNode;

	eyebrow?: string;
	actions?: ReactNode;
};

/** Shared hosting page frame: eyebrow + h1 header, optional actions, then the hosting sub-navigation. */
export default function HostPage({ title, description, children, eyebrow = 'Application hosting', actions }: Props) {
	return (
		<section className='host-screen'>
			<header className='page-header host-header'>
				<div>
					<p className='eyebrow'>{eyebrow}</p>
					<h1>{title}</h1>
					<p>{description}</p>
				</div>
				{actions && <div className='button-row host-header-actions'>{actions}</div>}
			</header>
			<HostNav />
			{children}
		</section>
	);
}
