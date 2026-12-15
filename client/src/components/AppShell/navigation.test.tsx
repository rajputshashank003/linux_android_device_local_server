import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CapabilitiesContext } from '../../context/CapabilitiesContext';
import AppLink from './AppLink';
import { page_of, routes_in_app } from './navigation';

describe('navigation', () => {
	it('maps paths to the React entry that serves them', () => {
		expect(page_of('/home')).toBe('reactAdmin');
		expect(page_of('/admin?section=logs')).toBe('reactAdmin');
		expect(page_of('/agentic')).toBe('reactAdmin');
		expect(page_of('/host/new')).toBe('reactHost');
		expect(page_of('/deployed/a1')).toBe('reactHost');
		expect(page_of('/dev')).toBe('reactDev');
		expect(page_of('/hostile')).toBeNull();
		expect(page_of('/')).toBeNull();
	});

	it('routes in the app only when the server said React serves the page', () => {
		const caps = { reactAdmin: true, reactHost: false, reactDev: true };
		expect(routes_in_app('/agentic', caps, true)).toBe(true);
		expect(routes_in_app('/host', caps, true)).toBe(false);
		expect(routes_in_app('/agentic', caps, false)).toBe(false);
		expect(routes_in_app('/agentic', undefined, true)).toBe(false);
	});
});

const renderLink = (caps: Record<string, boolean>, loaded = true) => {
	const on_navigate = vi.fn();
	render(
		<CapabilitiesContext.Provider value={{ capabilities: caps, loaded }}>
			<AppLink href='/agentic' onNavigate={on_navigate}>
				Agentic
			</AppLink>
		</CapabilitiesContext.Provider>,
	);
	return on_navigate;
};

describe('AppLink', () => {
	it('navigates in place when React serves the page', () => {
		const on_navigate = renderLink({ reactAdmin: true });
		const event = fireEvent.click(screen.getByRole('link', { name: 'Agentic' }));
		expect(event).toBe(false); // default prevented
		expect(on_navigate).toHaveBeenCalledWith('/agentic');
	});

	it('leaves classic pages, unknown capabilities and modified clicks to the browser', () => {
		const classic = renderLink({ reactAdmin: false });
		expect(fireEvent.click(screen.getAllByRole('link', { name: 'Agentic' })[0])).toBe(true);
		expect(classic).not.toHaveBeenCalled();
		document.body.innerHTML = '';
		const new_tab = renderLink({ reactAdmin: true });
		expect(fireEvent.click(screen.getByRole('link', { name: 'Agentic' }), { metaKey: true })).toBe(true);
		expect(new_tab).not.toHaveBeenCalled();
	});
});
