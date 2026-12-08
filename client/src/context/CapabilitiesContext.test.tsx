import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { CapabilitiesProvider, useCapabilities, useFeature } from './CapabilitiesContext';
import { getCapabilities } from '../utils/api_request/capabilities';

vi.mock('../utils/api_request/capabilities', () => ({
	CAPABILITIES_FALLBACK: { management: false, preview: false, zip: false },
	getCapabilities: vi.fn(),
}));

function Probe(): React.JSX.Element {
	const chat = useFeature('chat');
	const caps = useCapabilities();
	return (
		<p>
			chat:{String(chat)} zip:{String(caps.zip)}
		</p>
	);
}

describe('CapabilitiesProvider', () => {
	beforeEach(() => vi.mocked(getCapabilities).mockReset());

	it('treats features as on until the server answers, then applies the response', async () => {
		let resolve: (value: Record<string, boolean>) => void = () => undefined;
		vi.mocked(getCapabilities).mockReturnValue(new Promise((done) => (resolve = done)));
		render(
			<CapabilitiesProvider>
				<Probe />
			</CapabilitiesProvider>,
		);
		expect(screen.getByText('chat:true zip:false')).toBeInTheDocument();
		resolve({ chat: false, zip: true });
		expect(await screen.findByText('chat:false zip:true')).toBeInTheDocument();
	});

	it('uses a fixed value without requesting capabilities', () => {
		render(
			<CapabilitiesProvider value={{ chat: true, zip: true }}>
				<Probe />
			</CapabilitiesProvider>,
		);
		expect(screen.getByText('chat:true zip:true')).toBeInTheDocument();
		expect(getCapabilities).not.toHaveBeenCalled();
	});

	it('disables a feature the server does not list once loaded', async () => {
		vi.mocked(getCapabilities).mockResolvedValue({ management: true });
		render(
			<CapabilitiesProvider>
				<Probe />
			</CapabilitiesProvider>,
		);
		expect(await screen.findByText('chat:false zip:undefined')).toBeInTheDocument();
	});
});
