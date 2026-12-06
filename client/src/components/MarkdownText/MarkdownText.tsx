import type { ReactNode } from 'react';

type InlineToken = { kind: 'text' | 'code' | 'strong' | 'em' | 'link'; value: string; href?: string };
const inlinePattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|https?:\/\/[^\s<]+)/g;

function inlineTokens(text: string): InlineToken[] {
	const tokens: InlineToken[] = [];
	let from = 0;
	for (const match of text.matchAll(inlinePattern)) {
		const index = match.index ?? 0;
		if (index > from) tokens.push({ kind: 'text', value: text.slice(from, index) });
		const token = match[0];
		if (token.startsWith('`')) tokens.push({ kind: 'code', value: token.slice(1, -1) });
		else if (token.startsWith('**')) tokens.push({ kind: 'strong', value: token.slice(2, -2) });
		else if (token.startsWith('*')) tokens.push({ kind: 'em', value: token.slice(1, -1) });
		else {
			const url = token.replace(/[),.!?]+$/, '');
			try {
				const parsed = new URL(url);
				if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported protocol');
				tokens.push({ kind: 'link', value: url, href: parsed.href });
			} catch {
				tokens.push({ kind: 'text', value: token });
			}
		}
		from = index + token.length;
	}
	if (from < text.length) tokens.push({ kind: 'text', value: text.slice(from) });
	return tokens;
}

function renderInline(text: string): ReactNode[] {
	return inlineTokens(text).map((token, index) => {
		if (token.kind === 'code') return <code key={index}>{token.value}</code>;
		if (token.kind === 'strong') return <strong key={index}>{token.value}</strong>;
		if (token.kind === 'em') return <em key={index}>{token.value}</em>;
		if (token.kind === 'link')
			return (
				<a key={index} href={token.href} target='_blank' rel='noopener noreferrer'>
					{token.value}
				</a>
			);
		return token.value;
	});
}

export default function MarkdownText({ text }: { text: string }): React.JSX.Element {
	const blocks: ReactNode[] = [];
	let paragraph: string[] = [];
	let list: { kind: 'ul' | 'ol'; items: string[] } | null = null;
	let code: string[] | null = null;
	const flushParagraph = () => {
		if (paragraph.length) blocks.push(<p key={`p-${blocks.length}`}>{renderInline(paragraph.join(' '))}</p>);
		paragraph = [];
	};
	const flushList = () => {
		if (list) {
			const Element = list.kind;
			blocks.push(
				<Element key={`list-${blocks.length}`}>
					{list.items.map((item, index) => (
						<li key={index}>{renderInline(item)}</li>
					))}
				</Element>,
			);
		}
		list = null;
	};
	const lines = text.split(/\r?\n/);
	for (const line of lines) {
		if (line.trim().startsWith('```')) {
			flushParagraph();
			flushList();
			if (code) {
				blocks.push(
					<pre key={`code-${blocks.length}`}>
						<code>{code.join('\n')}</code>
					</pre>,
				);
				code = null;
			} else code = [];
			continue;
		}
		if (code) {
			code.push(line);
			continue;
		}
		if (!line.trim()) {
			flushParagraph();
			flushList();
			continue;
		}
		const heading = line.match(/^(#{1,3})\s+(.+)$/);
		if (heading) {
			flushParagraph();
			flushList();
			const level = heading[1].length;
			const content = renderInline(heading[2]);
			blocks.push(
				level === 1 ? (
					<h1 key={`h-${blocks.length}`}>{content}</h1>
				) : level === 2 ? (
					<h2 key={`h-${blocks.length}`}>{content}</h2>
				) : (
					<h3 key={`h-${blocks.length}`}>{content}</h3>
				),
			);
			continue;
		}
		const bullet = line.match(/^\s*[-*]\s+(.+)$/);
		const number = line.match(/^\s*\d+[.)]\s+(.+)$/);
		if (bullet || number) {
			flushParagraph();
			const kind = number ? 'ol' : 'ul';
			if (!list || list.kind !== kind) {
				flushList();
				list = { kind, items: [] };
			}
			list.items.push((bullet || number)![1]);
			continue;
		}
		flushList();
		paragraph.push(line.trim());
	}
	flushParagraph();
	flushList();
	if (code)
		blocks.push(
			<pre key={`code-${blocks.length}`}>
				<code>{code.join('\n')}</code>
			</pre>,
		);
	return <div className='markdown-content'>{blocks}</div>;
}
