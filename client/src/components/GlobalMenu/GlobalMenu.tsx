import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, Github, History, Laptop, Menu, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { REPOSITORY_URL } from '../../constants';
import './GlobalMenu.css';

const THEMES = [
	{ value: 'light', label: 'Light', icon: Sun },
	{ value: 'dark', label: 'Dark', icon: Moon },
	{ value: 'system', label: 'System', icon: Laptop },
] as const;

export function legacySwitchHref(pathname: string): string {
	return `/ui?mode=legacy&next=${encodeURIComponent(pathname)}`;
}

export default function GlobalMenu(): React.JSX.Element {
	const location = useLocation();
	const root = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const { preference, setThemePreference } = useTheme();
	const close = useCallback((restoreFocus: boolean) => {
		setOpen(false);
		if (restoreFocus) trigger.current?.focus();
	}, []);
	useEffect(() => {
		if (!open) return;
		const outside = (event: PointerEvent) => {
			if (root.current && !root.current.contains(event.target as Node)) close(false);
		};
		const key = (event: KeyboardEvent) => {
			if (event.key === 'Escape') close(true);
		};
		document.addEventListener('pointerdown', outside);
		document.addEventListener('keydown', key);
		return () => {
			document.removeEventListener('pointerdown', outside);
			document.removeEventListener('keydown', key);
		};
	}, [open, close]);
	// Tabbing out of the open menu closes it, so it never lingers over the page behind the focus.
	const onBlur = (event: React.FocusEvent<HTMLDivElement>) => {
		if (open && !root.current?.contains(event.relatedTarget as Node | null)) close(false);
	};
	return (
		<div className='global-menu' ref={root} onBlur={onBlur}>
			<button
				ref={trigger}
				className='icon-button ghost'
				type='button'
				aria-label='Open menu'
				aria-haspopup='menu'
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}>
				<Menu aria-hidden='true' />
			</button>
			{open && (
				<div className='global-menu-panel' role='menu' aria-label='MyFile menu'>
					<p className='global-menu-label'>Theme</p>
					<div className='global-menu-themes' role='radiogroup' aria-label='Theme'>
						{THEMES.map(({ value, label, icon: Icon }) => (
							<button key={value} type='button' role='radio' aria-checked={preference === value} onClick={() => setThemePreference(value)}>
								<Icon aria-hidden='true' />
								{label}
							</button>
						))}
					</div>
					<div className='global-menu-sep' />
					<a className='global-menu-item' role='menuitem' href={legacySwitchHref(location.pathname)}>
						<History aria-hidden='true' />
						<span>
							<strong>Classic interface</strong>
							<small>Switch this browser to the legacy pages</small>
						</span>
					</a>
					<a className='global-menu-item' role='menuitem' href={REPOSITORY_URL} target='_blank' rel='noopener noreferrer'>
						<Github aria-hidden='true' />
						<span>
							<strong>Source on GitHub</strong>
							<small>Open-source repository</small>
						</span>
					</a>
					{preference !== 'system' && (
						<p className='global-menu-foot'>
							<Check aria-hidden='true' /> Theme saved on this device
						</p>
					)}
				</div>
			)}
		</div>
	);
}
