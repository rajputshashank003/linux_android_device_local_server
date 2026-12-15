/**
 * The public landing page (index.html → landing-main.tsx) is served to everyone, signed in or not. Its import graph
 * must not reach admin screens or authenticated API helpers, so shared components can never leak admin code (or its
 * chunk names) into the public bundle.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = dirname(fileURLToPath(import.meta.url));
const IMPORT = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;
const EXTENSIONS = ['.tsx', '.ts', '/index.tsx', '/index.ts'];

const resolve_local = (from: string, spec: string): string | null => {
	if (!spec.startsWith('.')) return null;
	const base = resolve(dirname(from), spec);
	if (existsSync(base) && /\.(tsx?|css)$/.test(base)) return base;
	for (const ext of EXTENSIONS) if (existsSync(base + ext)) return base + ext;
	return null;
};

const closure = (entry: string): Set<string> => {
	const seen = new Set<string>();
	const stack = [entry];
	while (stack.length) {
		const file = stack.pop() as string;
		if (seen.has(file) || file.endsWith('.css')) continue;
		seen.add(file);
		for (const match of readFileSync(file, 'utf8').matchAll(IMPORT)) {
			const next = resolve_local(file, match[1] ?? match[2] ?? match[3]);
			if (next) stack.push(next);
		}
	}
	return seen;
};

describe('public landing bundle', () => {
	it('imports no admin screens, API helpers or admin-only contexts', () => {
		const files = [...closure(join(SRC, 'landing-main.tsx'))].map((file) => file.slice(SRC.length + 1));
		expect(files.length).toBeGreaterThan(3);
		const leaks = files.filter(
			(file) =>
				(file.startsWith('screens/') && !file.startsWith('screens/Landing/')) ||
				file.startsWith('utils/api_request/') ||
				file.startsWith('context/CapabilitiesContext') ||
				file.startsWith('components/AppShell/') ||
				file.startsWith('components/ToolPanel/'),
		);
		expect(leaks).toEqual([]);
	});
});
