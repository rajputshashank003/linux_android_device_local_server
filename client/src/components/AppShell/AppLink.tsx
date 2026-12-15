import { useContext, type ReactNode } from 'react';
import { CapabilitiesContext } from '../../context/CapabilitiesContext';
import { is_modified_click, routes_in_app } from './navigation';
import { prefetch_page } from '../../routes/lazy_pages';

type AppLinkProps = {
	href: string;
	children: ReactNode;
	/** Called for in-app navigation instead of reloading (the shell passes its own navigate). */
	onNavigate: (href: string) => void;

	className?: string;
	current?: boolean;
	label?: string;
	tooltip?: string;
};

/** A real link (open in new tab works) that switches page in place when React serves the target. */
export default function AppLink({ href, children, onNavigate, className, current, label, tooltip }: AppLinkProps): React.JSX.Element {
	const state = useContext(CapabilitiesContext);
	const click = (event: React.MouseEvent<HTMLAnchorElement>) => {
		if (is_modified_click(event) || !routes_in_app(href, state?.capabilities, state?.loaded ?? false)) return;
		event.preventDefault();
		onNavigate(href);
	};
	const warm = () => prefetch_page(href);
	return (
		<a
			className={className}
			href={href}
			aria-current={current ? 'page' : undefined}
			aria-label={label}
			data-tooltip={tooltip}
			onClick={click}
			onPointerEnter={warm}
			onFocus={warm}>
			{children}
		</a>
	);
}
