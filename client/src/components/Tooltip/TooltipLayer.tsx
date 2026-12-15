import { useEffect } from 'react';
import { install_tooltips } from './tooltips';
import './Tooltip.css';

/** Mount once per React root; every `[data-tooltip]` element in the document then gets the shared tooltip. */
export default function TooltipLayer(): null {
	useEffect(() => install_tooltips(), []);
	return null;
}
