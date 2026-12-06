import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import MarkdownText from './MarkdownText';

describe('MarkdownText', () => {
	it('renders supported markdown as safe semantic elements', () => {
		render(<MarkdownText text={'## Summary\n\n**Bold** and `code`\n- item\n\nhttps://example.com'} />);
		expect(screen.getByRole('heading', { name: 'Summary' })).toBeInTheDocument();
		expect(screen.getByText('Bold').tagName).toBe('STRONG');
		expect(screen.getByText('code').tagName).toBe('CODE');
		expect(screen.getByText('item')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'https://example.com' })).toHaveAttribute('rel', 'noopener noreferrer');
	});
	it('does not interpret raw HTML or unsafe links as markup', () => {
		const { container } = render(<MarkdownText text={'<img src=x onerror=alert(1)> javascript:alert(1)'} />);
		expect(container.querySelector('img')).toBeNull();
		expect(screen.queryByRole('link')).toBeNull();
		expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
	});
});
