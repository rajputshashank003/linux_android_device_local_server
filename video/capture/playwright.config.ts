// Playwright config for the film captures. Run from client/ (it has Playwright installed); see README.md.
import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: __dirname,
	testMatch: process.env.SPEC ?? 'capture.spec.ts',
	fullyParallel: true,
	workers: 1, // terminal shots share the demo shells; parallel runs take them over from each other
	reporter: 'list',
	timeout: 90_000,
	use: { baseURL: 'http://127.0.0.1:5175', channel: 'chrome' },
});
