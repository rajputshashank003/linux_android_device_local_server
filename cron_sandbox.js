'use strict';
// Runs one Cron Jobs script. Started by cron_runners.py as `node --permission [--allow-net] -e <this file>` with the
// job on stdin, so Node's permission model already blocks the file system, child processes, workers and addons.
// The code runs inside a fresh vm context that has fetch, console, timers and the web APIs, but no require,
// process or module. Output protocol, one JSON object per stdout line:
//   {"t":"log","level":"log|info|warn|error|debug","ms":<since start>,"text":"..."}
//   {"t":"result","ok":true,"value":"<JSON text>"} or {"t":"result","ok":false,"error":"...","stack":"..."}
const vm = require('node:vm');
const util = require('node:util');
const net = require('node:net');
const dns = require('node:dns').promises;

const started = Date.now();
const write = (line) => process.stdout.write(JSON.stringify(line) + '\n');

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
	input += chunk;
});
process.stdin.on('end', () => {
	main().catch((error) => finish({ t: 'result', ok: false, error: 'The script runner failed: ' + String(error && error.message) }));
});

let finished = false;
function finish(line) {
	if (finished) return;
	finished = true;
	write(line);
	// Timers or sockets the job left open must not keep the process alive.
	process.stdout.write('', () => process.exit(line.ok ? 0 : 1));
}

function make_console(max_output) {
	let used = 0;
	let dropped = false;
	const emit = (level) =>
		(...args) => {
			const text = util.formatWithOptions({ depth: 4, colors: false, breakLength: 120, maxStringLength: 4000 }, ...args);
			used += Buffer.byteLength(text) + 16;
			if (used > max_output) {
				if (!dropped) {
					dropped = true;
					write({ t: 'log', level: 'warn', ms: Date.now() - started, text: '… more output was dropped (log limit reached)' });
				}
				return;
			}
			write({ t: 'log', level, ms: Date.now() - started, text });
		};
	return Object.freeze({
		log: emit('log'),
		info: emit('info'),
		warn: emit('warn'),
		error: emit('error'),
		debug: emit('debug'),
		table: emit('log'),
		dir: emit('log'),
	});
}

// Same policy as cron_runners.py: cloud metadata, link-local, multicast and unspecified addresses are refused.
function is_blocked(address) {
	let ip = String(address).split('%')[0].toLowerCase();
	const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
	if (mapped) ip = mapped[1];
	if (net.isIPv4(ip)) {
		const [a, b] = ip.split('.').map(Number);
		return a === 0 || (a === 169 && b === 254) || ip === '100.100.100.200' || a >= 224;
	}
	if (net.isIPv6(ip)) {
		return ip === '::' || /^fe[89ab]/.test(ip) || ip.startsWith('ff') || ip === 'fd00:ec2::254';
	}
	return true;
}

async function check_target(url) {
	if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new TypeError('Only http and https URLs can be fetched.');
	const host = url.hostname.replace(/^\[|\]$/g, '');
	const addresses = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
	if (addresses.some((entry) => is_blocked(entry.address))) {
		throw new TypeError(`${url.hostname} is blocked (cloud metadata or link-local address).`);
	}
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

async function guarded_fetch(resource, init = {}) {
	let request = new Request(resource, init);
	const follow = request.redirect === 'follow';
	for (let hop = 0; hop <= 5; hop += 1) {
		await check_target(new URL(request.url));
		const response = await fetch(request, { redirect: 'manual' });
		const location = response.headers.get('location');
		if (!follow || !REDIRECTS.has(response.status) || !location) return response;
		const next = new URL(location, request.url);
		const keep_body = response.status === 307 || response.status === 308;
		const same_host = next.host === new URL(request.url).host;
		const headers = new Headers(request.headers);
		if (!same_host) ['authorization', 'cookie', 'proxy-authorization'].forEach((name) => headers.delete(name));
		request = new Request(next, {
			method: keep_body ? request.method : request.method === 'HEAD' ? 'HEAD' : 'GET',
			headers,
			body: keep_body && init.body !== undefined ? init.body : undefined,
			signal: request.signal,
			redirect: 'manual',
		});
	}
	throw new TypeError('Stopped after 5 redirects.');
}

function to_json(value, max_result) {
	if (value === undefined) return 'null';
	let text;
	try {
		text = JSON.stringify(value);
	} catch {
		text = JSON.stringify(util.inspect(value, { depth: 4 }));
	}
	if (text === undefined) text = 'null';
	if (Buffer.byteLength(text) > max_result) {
		text = JSON.stringify({ truncated: true, preview: text.slice(0, Math.floor(max_result / 2)) });
	}
	return text;
}

async function main() {
	const job = JSON.parse(input);
	const console_ = make_console(job.maxOutput || 16384);
	process.on('unhandledRejection', (reason) => console_.error('Unhandled rejection:', reason));
	const sandbox = {
		console: console_,
		fetch: guarded_fetch,
		Request,
		Response,
		Headers,
		FormData,
		Blob,
		URL,
		URLSearchParams,
		AbortController,
		AbortSignal,
		TextEncoder,
		TextDecoder,
		setTimeout,
		clearTimeout,
		setInterval,
		clearInterval,
		queueMicrotask,
		structuredClone,
		atob,
		btoa,
		crypto: globalThis.crypto,
		performance: Object.freeze({ now: () => performance.now() }),
		sleep: (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0))),
	};
	const context = vm.createContext(sandbox, { name: 'cron-job', codeGeneration: { strings: false, wasm: false } });
	let run;
	try {
		// The job's code is the body of an async function: top-level await and return both work.
		const script = new vm.Script(`(async function job(ctx) {\n${job.code}\n})`, { filename: 'job.js', lineOffset: -1 });
		run = script.runInContext(context, { timeout: job.timeoutMs });
	} catch (error) {
		return finish({ t: 'result', ok: false, error: 'Syntax error: ' + String(error && error.message), stack: '' });
	}
	try {
		const value = await run(Object.freeze(job.context || {}));
		finish({ t: 'result', ok: true, value: to_json(value, job.maxResult || 16384) });
	} catch (error) {
		const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error);
		// Keep the job's own frames; the runner's frames say nothing useful to the user.
		const lines = error && error.stack ? String(error.stack).split('\n') : [];
		const stack = lines.filter((line, index) => index === 0 || line.includes('job.js')).slice(0, 8).join('\n');
		finish({ t: 'result', ok: false, error: message || 'The script threw an error.', stack });
	}
}
