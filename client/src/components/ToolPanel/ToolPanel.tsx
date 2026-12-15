import type { ReactNode } from 'react';
import { ArrowLeftRight, Maximize2, X } from 'lucide-react';
import ToolHost from './ToolHost';
import { TOOL_PANEL_ATTR } from './embedded';
import type { Tool } from './tools';
import type { PanelSide } from './useToolPanel';
import './ToolPanel.css';

type ToolPanelProps = {
	tool: Tool;
	side: PanelSide;
	initialPath: string;
	routes: ReactNode;
	onPathChange: (path: string) => void;
	onSwap: () => void;
	onOpenPage: () => void;
	onClose: () => void;

	/** Narrow screens: shown in a bottom sheet, so swapping sides is not offered. */
	overlay?: boolean;
	/** Shown after the tool name, for example the Tools section ("Logs"). */
	section?: string | null;
};

/** Side panel chrome (tiny title + ghost round actions) around a screen rendered by ToolHost. */
export default function ToolPanel({
	tool,
	side,
	initialPath,
	routes,
	onPathChange,
	onSwap,
	onOpenPage,
	onClose,
	overlay = false,
	section = null,
}: ToolPanelProps): React.JSX.Element {
	const Icon = tool.icon;
	const panelProps = { [TOOL_PANEL_ATTR]: tool.id };
	return (
		<section className='tool-panel' aria-label={`${tool.label} panel`} data-overlay={overlay || undefined} {...panelProps}>
			<header className='tool-panel-header'>
				<span className='tool-panel-title'>
					<Icon aria-hidden='true' />
					{tool.label}
					{section && <span className='tool-panel-section'>{section}</span>}
				</span>
				<div className='tool-panel-actions'>
					{!overlay && (
						<button
							className='tool-panel-action'
							type='button'
							aria-label={side === 'end' ? 'Move panel to the left' : 'Move panel to the right'}
							data-tooltip={side === 'end' ? 'Move to the left' : 'Move to the right'}
							onClick={onSwap}>
							<ArrowLeftRight aria-hidden='true' />
						</button>
					)}
					<button
						className='tool-panel-action'
						type='button'
						aria-label={`Open ${tool.label} as a full page`}
						data-tooltip='Open as full page'
						onClick={onOpenPage}>
						<Maximize2 aria-hidden='true' />
					</button>
					<button
						className='tool-panel-action'
						type='button'
						aria-label={`Close ${tool.label} panel`}
						data-tooltip='Close panel'
						data-shortcut='Esc'
						onClick={onClose}>
						<X aria-hidden='true' />
					</button>
				</div>
			</header>
			<div className='tool-panel-body'>
				<ToolHost key={tool.id} initialPath={initialPath} fallbackPath={tool.href} routes={routes} onPathChange={onPathChange} />
			</div>
		</section>
	);
}
