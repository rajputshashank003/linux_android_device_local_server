import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, Feather, Github, History, Laptop, Menu, Moon, Sparkles, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { REPOSITORY_URL } from '../../constants';
import { read_lite_preference, set_lite_preference, type LitePreference } from '../../utils/lite_mode';
import './GlobalMenu.css';

const THEMES = [
	{ value: 'light', label: 'Light', icon: Sun },
	{ value: 'dark', label: 'Dark', icon: Moon },
	{ value: 'system', label: 'System', icon: Laptop },
] as const;

const EFFECTS = [
	{ value: 'auto', label: 'Auto', icon: Laptop },
	{ value: 'off', label: 'Full', icon: Sparkles },
	{ value: 'on', label: 'Lite', icon: Feather },
] as const;

/** Places the sliding highlight of a three-way switch under its chosen option (none chosen: hidden). */
const segment_style = (index: number) => ({ '--segment-index': index, '--segment-on': index < 0 ? 0 : 1 }) as React.CSSProperties;

export function legacySwitchHref(pathname: string): string {
	return `/ui?mode=legacy&next=${encodeURIComponent(pathname)}`;
}

export default function GlobalMenu(): React.JSX.Element {
	const location = useLocation();
	const root = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const { preference, setThemePreference } = useTheme();
	const [lite, setLite] = useState<LitePreference>(read_lite_preference);
	const chooseEffects = useCallback((value: LitePreference) => {
		set_lite_preference(value);
		setLite(value);
	}, []);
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
				<div className='global-menu-panel' role='menu' aria-label='YouNode menu'>
					<p className='global-menu-label'>Theme</p>
					<div
						className='global-menu-themes'
						role='radiogroup'
						aria-label='Theme'
						style={segment_style(THEMES.findIndex((item) => item.value === preference))}>
						{THEMES.map(({ value, label, icon: Icon }) => (
							<button key={value} type='button' role='radio' aria-checked={preference === value} onClick={() => setThemePreference(value)}>
								<Icon aria-hidden='true' />
								{label}
							</button>
						))}
					</div>
					<p className='global-menu-label'>Effects</p>
					<div
						className='global-menu-themes'
						role='radiogroup'
						aria-label='Effects'
						style={segment_style(EFFECTS.findIndex((item) => item.value === lite))}>
						{EFFECTS.map(({ value, label, icon: Icon }) => (
							<button key={value} type='button' role='radio' aria-checked={lite === value} onClick={() => chooseEffects(value)}>
								<Icon aria-hidden='true' />
								{label}
							</button>
						))}
					</div>
					<p className='global-menu-hint'>Lite uses solid surfaces and no animation. Auto picks it on low-memory devices.</p>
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
