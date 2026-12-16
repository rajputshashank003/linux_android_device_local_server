import type { LucideIcon } from 'lucide-react';
import AppLink from './AppLink';
import { usePillTabs } from '../PillTabs/usePillTabs';

export type TabItem = { href: string; label: string; icon: LucideIcon; current: boolean };

type MobileTabBarProps = {
	items: TabItem[];
	hidden: boolean;
	onNavigate: (href: string) => void;
};

/** Bottom navigation for phones: glass bar with a highlight that slides to the current page. */
export default function MobileTabBar({ items, hidden, onNavigate }: MobileTabBarProps): React.JSX.Element {
	const current = items.find((item) => item.current)?.href;
	const ref = usePillTabs(current);
	return (
		<nav className='tab-bar' aria-label='Primary' data-hidden={hidden || undefined}>
			<div ref={ref} className='tab-bar-items pill-tabs'>
				{items.map(({ href, label, icon: Icon, current: here }) => (
					<AppLink key={href} className='tab-bar-item' href={href} current={here} label={label} onNavigate={onNavigate}>
						<Icon aria-hidden='true' />
						<span>{label}</span>
					</AppLink>
				))}
			</div>
		</nav>
	);
}
