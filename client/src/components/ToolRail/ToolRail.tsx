import { useCallback, useEffect, useRef, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import type { Tool, ToolId } from '../ToolPanel/tools';
import './ToolRail.css';

export const RAIL_PIN_KEY = 'myforever-tool-rail-pinned';
const PEEK_DELAY_MS = 120;

export type RailTool = Tool & { current: boolean };

type ToolRailProps = {
	tools: RailTool[];
	openId: ToolId | null;
	onOpen: (id: ToolId) => void;
	onClose: () => void;

	/** Rail: collapsed icons, hover/focus peek, pin. Drawer (narrow screens): always expanded, no pin. */
	variant?: 'rail' | 'drawer';
	pinned?: boolean;
	onTogglePin?: () => void;
	/** Drawer only: dismiss after a choice, on Escape or on the scrim. */
	onDismiss?: () => void;
	panelId?: string;
};

/**
 * "Open beside" rail (Chrome vertical-tabs style): opens Tools, Agentic, Terminal or Hosting next to the page. Collapsed it is an icon column; hovering with a mouse
 * or moving keyboard focus into it peeks the labels as an overlay that does not reflow the page; pinning
 * keeps it expanded and then it takes layout space.
 */
export default function ToolRail({
	tools,
	openId,
	onOpen,
	onClose,
	variant = 'rail',
	pinned = false,
	onTogglePin,
	onDismiss,
	panelId = 'tool-panel',
}: ToolRailProps): React.JSX.Element {
	const [hovered, setHovered] = useState(false);
	const [focused, setFocused] = useState(false);
	const timer = useRef(0);
	const pointerFocus = useRef(false);
	const drawer = variant === 'drawer';
	const expanded = drawer || pinned || hovered || focused;

	useEffect(() => () => window.clearTimeout(timer.current), []);
	// The drawer opens from the header button: move focus into it, and let Escape close it from anywhere.
	const navRef = useRef<HTMLElement>(null);
	useEffect(() => {
		if (!drawer) return undefined;
		navRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') onDismiss?.();
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, [drawer, onDismiss]);

	const onPointerEnter = useCallback((event: React.PointerEvent) => {
		if (event.pointerType !== 'mouse') return;
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => setHovered(true), PEEK_DELAY_MS);
	}, []);
	const onPointerLeave = useCallback(() => {
		window.clearTimeout(timer.current);
		setHovered(false);
	}, []);
	// Clicks focus buttons too; only keyboard focus should peek (and keep peeking after the pointer leaves).
	const onPointerDown = useCallback(() => {
		pointerFocus.current = true;
	}, []);
	const onFocus = useCallback(() => {
		if (!pointerFocus.current) setFocused(true);
		pointerFocus.current = false;
	}, []);
	const onBlur = useCallback((event: React.FocusEvent<HTMLElement>) => {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
	}, []);
	const onKeyDown = useCallback(
		(event: React.KeyboardEvent) => {
			// The drawer's Escape is handled at document level (above).
			if (event.key !== 'Escape' || drawer) return;
			setHovered(false);
			setFocused(false);
		},
		[drawer],
	);
	const choose = useCallback(
		(tool: RailTool) => {
			if (tool.current) return;
			onOpen(tool.id);
			if (drawer) onDismiss?.();
		},
		[drawer, onDismiss, onOpen],
	);

	const PinIcon = pinned ? PanelLeftClose : PanelLeftOpen;
	return (
		<>
			{drawer && <div className='tool-rail-scrim' aria-hidden='true' onClick={onDismiss} />}
			<nav
				ref={navRef}
				className='tool-rail'
				aria-label='Open beside'
				data-variant={variant}
				data-pinned={(pinned && !drawer) || undefined}
				data-expanded={expanded || undefined}
				onPointerEnter={drawer ? undefined : onPointerEnter}
				onPointerLeave={drawer ? undefined : onPointerLeave}
				onPointerDown={onPointerDown}
				onFocus={drawer ? undefined : onFocus}
				onBlur={drawer ? undefined : onBlur}
				onKeyDown={onKeyDown}>
				<div className='tool-rail-surface'>
					{drawer ? (
						<p className='tool-rail-heading'>Open a tool over this page</p>
					) : (
						<button
							className='tool-rail-item tool-rail-pin'
							type='button'
							aria-pressed={pinned}
							aria-label={pinned ? 'Collapse the sidebar' : 'Keep the sidebar open'}
							onClick={onTogglePin}>
							<PinIcon aria-hidden='true' />
							<span className='tool-rail-label'>Open beside</span>
						</button>
					)}
					<ul className='tool-rail-list'>
						{tools.map((tool) => {
							const Icon = tool.icon;
							const open = tool.id === openId && !tool.current;
							return (
								<li key={tool.id} className='tool-rail-row' data-open={open || undefined} data-current={tool.current || undefined}>
									<button
										className='tool-rail-item'
										type='button'
										aria-label={tool.current ? `${tool.label} (this page)` : `Open ${tool.label} beside this page`}
										aria-pressed={open}
										aria-disabled={tool.current || undefined}
										aria-controls={open ? panelId : undefined}
										onClick={() => choose(tool)}>
										<Icon aria-hidden='true' />
										<span className='tool-rail-label'>{tool.label}</span>
										{tool.current && <span className='tool-rail-hint'>This page</span>}
									</button>
									{open && (
										<button className='tool-rail-close' type='button' aria-label={`Close ${tool.label}`} onClick={onClose}>
											<X aria-hidden='true' />
										</button>
									)}
								</li>
							);
						})}
					</ul>
				</div>
			</nav>
		</>
	);
}
