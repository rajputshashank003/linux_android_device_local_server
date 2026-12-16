import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { report_success, report_unreachable, reset_connection_state } from '../../utils/connection_state';
import ConnectionStatus from './ConnectionStatus';

describe('ConnectionStatus', () => {
	afterEach(() => reset_connection_state());

	it('is hidden while online and appears while the server is unreachable or the device is offline', () => {
		render(<ConnectionStatus />);
		expect(screen.queryByRole('status')).not.toBeInTheDocument();
		act(() => report_unreachable());
		expect(screen.getByRole('status')).toHaveTextContent('Reconnecting…');
		act(() => report_success());
		expect(screen.queryByRole('status')).not.toBeInTheDocument();
		act(() => {
			window.dispatchEvent(new Event('offline'));
		});
		expect(screen.getByRole('status')).toHaveTextContent('Offline');
		act(() => {
			window.dispatchEvent(new Event('online'));
		});
		expect(screen.queryByRole('status')).not.toBeInTheDocument();
	});
});
