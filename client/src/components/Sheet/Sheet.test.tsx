import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Sheet, { DRAG_THRESHOLD, backdrop_level, next_snap, rubber_band } from './Sheet';

describe('next_snap', () => {
	it('closes from half on a drag or flick down', () => {
		expect(next_snap('half', DRAG_THRESHOLD + 1, 0)).toBe('close');
		expect(next_snap('half', 10, 0.9)).toBe('close');
	});
	it('goes from full to half, and up to full', () => {
		expect(next_snap('full', DRAG_THRESHOLD + 1, 0)).toBe('half');
		expect(next_snap('half', -(DRAG_THRESHOLD + 1), 0)).toBe('full');
		expect(next_snap('half', -5, -0.9)).toBe('full');
	});
	it('stays put on a small drag', () => {
		expect(next_snap('half', 20, 0.1)).toBe('half');
		expect(next_snap('full', -20, -0.1)).toBe('full');
	});
});

describe('Sheet focus', () => {
	const Harness = ({ open, snap = 'half' as const }: { open: boolean; snap?: 'half' | 'full' }) => (
		<>
			<button type='button'>opener</button>
			<Sheet open={open} label='Tools' onClose={vi.fn()} snap={snap}>
				<button type='button'>first</button>
				<button type='button'>last</button>
			</Sheet>
		</>
	);

	it('moves focus into the sheet on open and back to the opener on close', () => {
		const { rerender } = render(<Harness open={false} />);
		screen.getByRole('button', { name: 'opener' }).focus();
		rerender(<Harness open />);
		expect(screen.getByRole('dialog', { name: 'Tools' })).toHaveFocus();
		rerender(<Harness open={false} />);
		expect(screen.getByRole('button', { name: 'opener' })).toHaveFocus();
	});

	it('keeps Tab inside the sheet at full height', async () => {
		render(<Harness open snap='full' />);
		screen.getByRole('button', { name: 'last' }).focus();
		await userEvent.tab();
		expect(screen.getByRole('button', { name: /full height|half height/ })).toHaveFocus(); // wraps to the handle
		await userEvent.tab({ shift: true });
		expect(screen.getByRole('button', { name: 'last' })).toHaveFocus();
	});

	it('leaves Escape to a menu inside it', () => {
		const close = vi.fn();
		render(
			<Sheet open label='Tools' onClose={close}>
				<div role='menu'>
					<button type='button' role='menuitem'>
						item
					</button>
				</div>
			</Sheet>,
		);
		fireEvent.keyDown(screen.getByRole('menuitem'), { key: 'Escape' });
		expect(close).not.toHaveBeenCalled();
		fireEvent.keyDown(document.body, { key: 'Escape' });
		expect(close).toHaveBeenCalledTimes(1);
	});
});

describe('Sheet', () => {
	it('renders nothing when closed', () => {
		render(
			<Sheet open={false} label='Tools' onClose={vi.fn()}>
				body
			</Sheet>,
		);
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});

	it('has no scrim at half height and closes on Escape', async () => {
		const on_close = vi.fn();
		const { container } = render(
			<Sheet open label='Tools' onClose={on_close}>
				body
			</Sheet>,
		);
		expect(screen.getByRole('dialog', { name: 'Tools' })).toHaveAttribute('data-snap', 'half');
		expect(container.querySelector('.sheet-scrim')).toBeNull();
		await userEvent.keyboard('{Escape}');
		expect(on_close).toHaveBeenCalledTimes(1);
	});

	it('the handle button toggles height and the scrim closes at full height', async () => {
		const on_snap = vi.fn();
		const on_close = vi.fn();
		const { container } = render(
			<Sheet open label='Tools' snap='full' onSnap={on_snap} onClose={on_close}>
				body
			</Sheet>,
		);
		await userEvent.click(screen.getByRole('button', { name: 'Make the panel half height' }));
		expect(on_snap).toHaveBeenCalledWith('half');
		fireEvent.click(container.querySelector('.sheet-scrim') as Element);
		expect(on_close).toHaveBeenCalled();
	});

	it('a drag down on the handle area closes from half height', () => {
		const on_close = vi.fn();
		const { container } = render(
			<Sheet open label='Tools' onClose={on_close}>
				body
			</Sheet>,
		);
		const grab = container.querySelector('.sheet-grab') as Element;
		fireEvent.pointerDown(grab, { button: 0, clientY: 300, pointerId: 1 });
		fireEvent.pointerMove(grab, { clientY: 420, pointerId: 1 });
		fireEvent.pointerUp(grab, { clientY: 420, pointerId: 1 });
		expect(on_close).toHaveBeenCalledTimes(1);
	});
});

describe('rubber_band', () => {
	it('follows less and less and never passes its limit', () => {
		expect(rubber_band(0)).toBe(0);
		expect(rubber_band(-30)).toBe(0);
		expect(rubber_band(60)).toBeLessThan(60);
		expect(rubber_band(400)).toBeGreaterThan(rubber_band(200));
		expect(rubber_band(100_000)).toBeLessThan(140);
	});
});

describe('backdrop_level', () => {
	it('is full at full height and follows an upward pull from half', () => {
		expect(backdrop_level('full', 0)).toBe(1);
		expect(backdrop_level('full', 160)).toBe(0.5);
		expect(backdrop_level('half', 0)).toBe(0);
		expect(backdrop_level('half', 40)).toBe(0);
		expect(backdrop_level('half', -110)).toBe(0.5);
		expect(backdrop_level('half', -1000)).toBe(1);
	});
});

describe('Sheet pull-up', () => {
	it('stretches with resistance from half height and the dimmed page behind never takes a tap', () => {
		const onClose = vi.fn();
		const { container } = render(
			<Sheet open label='Tool sheet' onClose={onClose}>
				body
			</Sheet>,
		);
		const grab = container.querySelector('.sheet-grab') as Element;
		fireEvent.pointerDown(grab, { pointerId: 1, button: 0, clientY: 500 });
		fireEvent.pointerMove(grab, { pointerId: 1, clientY: 300 });
		const sheet = container.querySelector('.sheet') as HTMLElement;
		const lift = parseFloat(sheet.style.getPropertyValue('--sheet-drag'));
		expect(lift).toBeLessThan(0);
		expect(lift).toBeGreaterThan(-200); // resisted: less than the finger moved
		const backdrop = container.querySelector('.sheet-backdrop') as HTMLElement;
		expect(Number(backdrop.style.getPropertyValue('--sheet-backdrop'))).toBeGreaterThan(0);
		fireEvent.click(backdrop);
		expect(onClose).not.toHaveBeenCalled();
	});
});
