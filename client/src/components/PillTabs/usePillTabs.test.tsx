import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { usePillTabs } from './usePillTabs';

const Tabs = ({ active }: { active: string }) => {
	const ref = usePillTabs(active);
	return (
		<nav ref={ref} className='pill-tabs' aria-label='Sections'>
			{['a', 'b'].map((key) => (
				<a key={key} href={`#${key}`} aria-current={key === active ? 'page' : undefined}>
					{key}
				</a>
			))}
		</nav>
	);
};

describe('usePillTabs', () => {
	it('marks the list for a still highlight first, then a sliding one on change', () => {
		const { container, rerender } = render(<Tabs active='a' />);
		const nav = container.querySelector('nav') as HTMLElement;
		expect(['still', 'on']).toContain(nav.dataset.indicator);
		expect(nav.style.getPropertyValue('--pill-w')).toMatch(/px$/);
		rerender(<Tabs active='b' />);
		expect(nav.dataset.indicator).toBe('on');
		expect(nav.dataset.fadeStart).toBe('false');
	});

	it('drops the highlight when nothing is active', () => {
		const { container } = render(<Tabs active='none' />);
		expect((container.querySelector('nav') as HTMLElement).dataset.indicator).toBeUndefined();
	});
});

describe('usePillTabs with a target part', () => {
	const IconTabs = ({ active }: { active: string }) => {
		const ref = usePillTabs(active, '.icon');
		return (
			<nav ref={ref} className='pill-tabs' aria-label='Sections'>
				{['a', 'b'].map((key) => (
					<a key={key} href={`#${key}`} aria-current={key === active ? 'page' : undefined}>
						<span className='icon'>{key}</span>
					</a>
				))}
			</nav>
		);
	};

	it('measures the part inside the active tab', () => {
		const { container } = render(<IconTabs active='b' />);
		const nav = container.querySelector('nav') as HTMLElement;
		expect(['still', 'on']).toContain(nav.dataset.indicator);
		expect(nav.style.getPropertyValue('--pill-x')).toMatch(/px$/);
		expect(nav.style.getPropertyValue('--pill-w')).toMatch(/px$/);
	});
});
