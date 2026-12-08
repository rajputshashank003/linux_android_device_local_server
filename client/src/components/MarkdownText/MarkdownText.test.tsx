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
	it('shifts heading levels so answers stay inside the page outline', () => {
		render(<MarkdownText text={'# Title\n\n## Part'} headingLevel={3} />);
		expect(screen.getByRole('heading', { name: 'Title', level: 3 })).toBeInTheDocument();
		expect(screen.getByRole('heading', { name: 'Part', level: 4 })).toBeInTheDocument();
	});
	it('renders fenced code blocks and numbered lists', () => {
		const { container } = render(<MarkdownText text={'1. one\n2. two\n\n```\nconst a = 1;\n```'} />);
		expect(container.querySelector('ol')?.children).toHaveLength(2);
		expect(container.querySelector('pre code')?.textContent).toBe('const a = 1;');
	});
});
