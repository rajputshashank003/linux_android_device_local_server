import { AbsoluteFill, Img, OffthreadVideo, Sequence, spring, staticFile, useVideoConfig } from 'remotion';
import { APP_FONT, MONO, SERIF } from '../brand';
import SPLIT from '../../public/motion/split.json';
import SHEET from '../../public/motion/sheet.json';
import {
	Backdrop,
	BrowserWindow,
	Camera,
	Cursor,
	D,
	Disclaimer,
	OUT,
	Phone,
	PHONE,
	Pill,
	REST,
	SNAP,
	SerifLine,
	WIN,
	WK,
	camAt,
	ease,
	lerp,
	pathAt,
	toScreen,
	ui,
	useF,
	world,
	zoom,
	typedAt,
	keyTimes,
	type Cam,
	type Pt,
} from './kit';

const fps = 30; // scene timings are in 30 fps units (useF), whatever the render fps
const S = (sec: number) => Math.round(sec * 30);

/** A Sequence whose from/duration are in 30 fps units. */
function Seq({ from, dur, children }: { from: number; dur: number; children: React.ReactNode }) {
	const { fps: real } = useVideoConfig();
	const k = real / 30;
	return (
		<Sequence from={Math.round(from * k)} durationInFrames={Math.round(dur * k)} layout='none'>
			{children}
		</Sequence>
	);
}

/* ============ 3 · install: Termux → Codex sets it up, or one command; three claims on the beat ============ */
type TLine = { at: number; text: string; kind: 'cmd' | 'ok' | 'out' };
const T_LINES: TLine[] = [
	{ at: 4, text: 'pkg install nodejs git', kind: 'cmd' },
	{ at: 36, text: '✓ nodejs 22.11.0 · git 2.47 installed', kind: 'ok' },
	{ at: 40, text: 'npm i -g @openai/codex', kind: 'cmd' },
	{ at: 72, text: '✓ added @openai/codex', kind: 'ok' },
	{ at: 75, text: 'codex', kind: 'cmd' },
];
export const INSTALL_AT = 8.5;
const ASK_AT = 96;
const CODEX_SENT = 155;
const ASK_CODEX = 'Set up github.com/rajputshashank003/younode';
const CODEX_STEPS = [
	{ at: 160, text: 'Read AGENTS.md and the README' },
	{ at: 168, text: 'git clone …/rajputshashank003/younode' },
	{ at: 176, text: 'bash run_myforever.sh' },
	{ at: 188, text: 'YouNode is running → http://localhost:8000', ok: true },
];
/** Every keystroke typed in the install scene, in film seconds (Film.tsx gives each one its own key sound). */
export const INSTALL_KEYS = [
	...T_LINES.filter((l) => l.kind === 'cmd').flatMap((l) => keyTimes(INSTALL_AT, l.at, l.text.length)),
	...keyTimes(INSTALL_AT, ASK_AT, ASK_CODEX.length),
];
/** Enter presses: a command runs as its output line appears, and the Codex request is sent. */
export const INSTALL_ENTERS = [...T_LINES.filter((l) => l.kind !== 'cmd').map((l) => INSTALL_AT + (l.at - 1) / 30), INSTALL_AT + 83 / 30, INSTALL_AT + CODEX_SENT / 30];
const CLAIMS = [
	{ at: S(14.86 - 8.5), text: 'Pure Python.' },
	{ at: S(16.22 - 8.5), text: 'No root.' },
	{ at: S(17.24 - 8.5), text: 'No database.' },
];
export function InstallScene() {
	const f = useF();
	const enter = spring({ frame: f, fps, config: { damping: 26, stiffness: 110 } });
	const leave = ease(f, 300, 315, SNAP);
	const cam = camAt(f, [
		[0, { s: 1.0, cx: 960, cy: 540 }],
		[76, { s: 1.0, cx: 960, cy: 540 }],
		[100, { s: 1.16, cx: 700, cy: 610 }],
		[178, { s: 1.18, cx: 700, cy: 620 }],
		[204, { s: 1.0, cx: 960, cy: 540 }],
		[315, { s: 1.04, cx: 960, cy: 540 }],
	]);
	const codexIn = ease(f, 84, 96, OUT);
	const typed = typedAt(f, INSTALL_AT, ASK_AT, ASK_CODEX.length);
	const sent = f >= CODEX_SENT;
	const cardIn = spring({ frame: f - 154, fps, config: { damping: 15, stiffness: 150, mass: 0.7 } });
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<Camera cam={cam}>
				<div
					style={{
						position: 'absolute',
						left: 110,
						top: 150,
						width: 1060,
						height: 760,
						borderRadius: 22,
						background: '#0b0d0c',
						boxShadow: '0 50px 140px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.09)',
						overflow: 'hidden',
						transform: `translateY(${(1 - enter) * 120}px) scale(${lerp(0.94, 1, enter)}) translateX(${-140 * leave}px)`,
						opacity: Math.min(1, enter * 1.5) * (1 - leave),
					}}>
					<div style={{ height: 46, display: 'flex', alignItems: 'center', gap: 8, padding: '0 18px', background: '#141716', fontFamily: APP_FONT, fontSize: 16, color: '#8a8a93' }}>
						{['#ff5f57', '#febc2e', '#28c840'].map((c) => (
							<span key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c }} />
						))}
						<span style={{ marginLeft: 14 }}>Termux — your phone</span>
					</div>
					<div style={{ padding: '22px 30px', fontFamily: MONO, fontSize: 23, lineHeight: 1.7, color: '#e4e4e7' }}>
						{T_LINES.map((line, i) => {
							if (f < line.at) return null;
							const n = line.kind === 'cmd' ? typedAt(f, INSTALL_AT, line.at, line.text.length) : line.text.length;
							const next = T_LINES[i + 1];
							const live = line.kind === 'cmd' && (!next || f < next.at) && !(line.text === 'codex' && f >= 84);
							return (
								<div key={i} style={{ color: line.kind === 'ok' ? D.accent : '#e4e4e7', whiteSpace: 'pre', opacity: line.kind === 'cmd' ? 1 : ease(f, line.at, line.at + 4) }}>
									{line.kind === 'cmd' ? <span style={{ color: D.accent }}>~ $ </span> : null}
									{line.text.slice(0, n)}
									{live && Math.floor(f / 8) % 2 === 0 ? <span style={{ background: D.accent }}>&nbsp;</span> : null}
								</div>
							);
						})}
						{f >= 84 ? (
							<div
								style={{
									marginTop: 18,
									borderRadius: 16,
									border: '1px solid rgba(255,255,255,0.16)',
									background: 'rgba(255,255,255,0.03)',
									padding: '16px 20px',
									opacity: codexIn,
									transform: `translateY(${(1 - codexIn) * 20}px)`,
								}}>
								<div style={{ fontFamily: APP_FONT, fontSize: 16, color: '#a1a1aa', marginBottom: 10, display: 'flex', gap: 10, alignItems: 'center' }}>
									<span style={{ width: 9, height: 9, borderRadius: 5, background: '#e4e4e7' }} /> Codex · in this folder
								</div>
								<div style={{ color: '#fafafa' }}>
									<span style={{ color: '#a1a1aa' }}>› </span>
									{ASK_CODEX.slice(0, typed)}
									{!sent && f >= ASK_AT - 4 && Math.floor(f / 8) % 2 === 0 ? <span style={{ background: '#fafafa' }}>&nbsp;</span> : null}
								</div>
								{CODEX_STEPS.map((s) =>
									f >= s.at ? (
										<div key={s.text} style={{ fontSize: 20, color: s.ok ? D.accent : '#a1a1aa', opacity: ease(f, s.at, s.at + 5), transform: `translateX(${(1 - ease(f, s.at, s.at + 8, OUT)) * -14}px)` }}>
											{s.ok ? '✓ ' : '• '}
											{s.text}
										</div>
									) : null,
								)}
								{f >= CODEX_SENT && f < 188 ? (
									<div style={{ fontSize: 18, color: '#71717a', marginTop: 4 }}>
										{'⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[Math.floor(f / 2) % 10]} working…
									</div>
								) : null}
							</div>
						) : null}
					</div>
				</div>
				<div style={{ position: 'absolute', left: 1240, top: 190, width: 600, opacity: 1 - leave }}>
					<div
						style={{
							padding: '22px 26px',
							borderRadius: 22,
							background: '#101113',
							border: '1px solid rgba(34,197,94,0.45)',
							boxShadow: '0 30px 80px rgba(0,0,0,0.6), 0 0 50px rgba(34,197,94,0.12)',
							opacity: Math.min(1, cardIn),
							transform: `translateY(${(1 - Math.min(1, cardIn)) * 40}px) scale(${lerp(0.9, 1, Math.min(1, cardIn))})`,
						}}>
						<div style={{ fontFamily: APP_FONT, fontSize: 18, color: '#86efac', letterSpacing: '0.06em', marginBottom: 10 }}>OR, ONE COMMAND</div>
						<div style={{ fontFamily: MONO, fontSize: 32, color: '#fafafa' }}>bash run_myforever.sh</div>
					</div>
					<div style={{ marginTop: 50, display: 'flex', flexDirection: 'column', gap: 18 }}>
						{CLAIMS.map((c) => {
							const t = spring({ frame: f - c.at, fps, config: { damping: 14, stiffness: 160, mass: 0.7 } });
							return (
								<div
									key={c.text}
									style={{ fontFamily: SERIF, fontSize: 84, color: D.ink, letterSpacing: '-0.02em', lineHeight: 1.05, opacity: Math.min(1, t), transform: `translateX(${(1 - t) * 60}px)`, filter: `blur(${Math.max(0, 1 - t) * 8}px)` }}>
									{c.text}
								</div>
							);
						})}
					</div>
				</div>
			</Camera>
			<Disclaimer opacity={ease(f, 60, 72) * (1 - leave)} />
		</AbsoluteFill>
	);
}

/* ============ 5 · clipboard: select + ⌘C on the laptop → it lands on the phone → tap to copy ============ */
const SNIPPET = 'ssh -p 8022 u0_a312@younode.local';
export function ClipScene() {
	const f = useF();
	const enter = spring({ frame: f, fps, config: { damping: 24, stiffness: 120 } });
	const phoneIn = spring({ frame: f - 6, fps, config: { damping: 22, stiffness: 110 } });
	const cam = camAt(f, [
		[0, { s: 1.22, cx: 640, cy: 420 }],
		[38, { s: 1.22, cx: 640, cy: 420 }],
		[66, { s: 1.16, cx: 1330, cy: 520 }],
		[112, { s: 1.16, cx: 1330, cy: 520 }],
		[140, { s: 1.0, cx: 960, cy: 540 }],
	]);
	const sel = ease(f, 10, 26);
	const key = spring({ frame: f - 28, fps, config: { damping: 10, stiffness: 220, mass: 0.5 } });
	const keyOut = ease(f, 48, 56);
	const fly = ease(f, 38, 68, OUT);
	const land = spring({ frame: f - 68, fps, config: { damping: 12, stiffness: 200, mass: 0.6 } });
	const toast = ease(f, 100, 106) * (1 - ease(f, 128, 136));
	const leave = ease(f, 140, 150, SNAP);
	const snip = { x: 260, y: 300 };
	const phoneX = 1180;
	const arcT = { x: lerp(snip.x + 40, phoneX + 60, fly), y: lerp(snip.y, 330, fly) - Math.sin(fly * Math.PI) * 220 };
	const laptopCursor = pathAt(f, [
		[0, { x: 900, y: 760 }],
		[10, { x: snip.x + 8, y: snip.y + 40 }],
		[26, { x: snip.x + 560, y: snip.y + 44 }],
		[40, { x: snip.x + 600, y: snip.y + 120 }],
	]);
	const touch = pathAt(f, [
		[80, { x: phoneX + 330, y: 760 }],
		[98, { x: phoneX + 210, y: 368 }],
	]);
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<Camera cam={cam}>
				<div style={{ position: 'absolute', inset: 0, opacity: 1 - leave }}>
					<div style={{ position: 'absolute', left: -170, top: 70, transform: `translateX(${(1 - enter) * -300}px) scale(0.74)`, transformOrigin: '0 0', opacity: Math.min(1, enter * 1.5) }}>
						<BrowserWindow src={ui('clipboard-dark')} url='files.costop.in/admin?section=clipboard' x={0} y={0} />
					</div>
					{/* a note on the laptop with the command in it */}
					<div style={{ position: 'absolute', left: snip.x - 30, top: snip.y - 70, width: 680, padding: '22px 30px', borderRadius: 18, background: '#121214', border: '1px solid rgba(255,255,255,0.12)', boxShadow: '0 30px 80px rgba(0,0,0,0.7)', opacity: Math.min(1, enter * 1.5) }}>
						<div style={{ fontFamily: APP_FONT, fontSize: 16, color: '#71717a', marginBottom: 10 }}>notes / server.md</div>
						<div style={{ fontFamily: MONO, fontSize: 25, color: '#e4e4e7', position: 'relative', display: 'inline-block' }}>
							<span style={{ position: 'absolute', left: -4, top: -2, bottom: -2, width: `calc(${sel * 100}% + 8px)`, background: 'rgba(59,130,246,0.4)', borderRadius: 4 }} />
							<span style={{ position: 'relative' }}>{SNIPPET}</span>
						</div>
					</div>
					{f >= 28 && keyOut < 1 ? (
						<div style={{ position: 'absolute', left: snip.x + 230, top: snip.y + 70, display: 'flex', gap: 10, transform: `scale(${Math.min(1.1, key)})`, opacity: 1 - keyOut }}>
							{['⌘', 'C'].map((k) => (
								<span key={k} style={{ width: 64, height: 64, borderRadius: 14, background: '#1c1c20', border: '1px solid rgba(255,255,255,0.2)', boxShadow: '0 6px 0 #0a0a0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: APP_FONT, fontSize: 30, fontWeight: 600, color: '#fafafa' }}>
									{k}
								</span>
							))}
						</div>
					) : null}
					<Phone src={ui('phone-clipboard-dark')} x={phoneX} y={lerp(1100, 100, phoneIn)} scale={0.96}>
						<div
							style={{
								position: 'absolute',
								left: 16,
								right: 16,
								top: 250,
								padding: '14px 16px',
								borderRadius: 16,
								background: '#0f1a13',
								border: '1px solid rgba(34,197,94,0.7)',
								boxShadow: `0 0 ${30 * Math.max(0, 1 - ease(f, 70, 110))}px rgba(34,197,94,0.6)`,
								fontFamily: MONO,
								fontSize: 15,
								color: '#e4e4e7',
								opacity: f >= 68 ? Math.min(1, land) : 0,
								transform: `scale(${lerp(0.8, 1, Math.min(1, land))})`,
							}}>
							{SNIPPET}
							<div style={{ fontFamily: APP_FONT, fontSize: 12, color: '#86efac', marginTop: 6 }}>From Laptop · just now · tap to copy</div>
						</div>
						<div style={{ position: 'absolute', left: '50%', bottom: 120, transform: `translate(-50%, ${(1 - toast) * 30}px)`, opacity: toast, padding: '10px 18px', borderRadius: 999, background: '#fafafa', color: '#09090b', fontFamily: APP_FONT, fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap' }}>
							✓ Copied on this phone
						</div>
					</Phone>
					{f >= 38 && f < 70 ? (
						<div style={{ position: 'absolute', left: arcT.x, top: arcT.y, padding: '12px 18px', borderRadius: 14, background: '#18181b', border: '1px solid rgba(255,255,255,0.18)', boxShadow: '0 20px 60px rgba(0,0,0,0.6)', fontFamily: MONO, fontSize: 21, color: '#fafafa', transform: `scale(${lerp(1, 0.7, fly)}) rotate(${lerp(-5, 3, fly)}deg)`, filter: `blur(${Math.sin(fly * Math.PI) * 1.4}px)`, whiteSpace: 'nowrap' }}>
							{SNIPPET}
						</div>
					) : null}
					<Cursor f={f} p={laptopCursor} name='Laptop' color={D.blue} clicks={[10, 30]} opacity={ease(f, 2, 8) * (1 - ease(f, 44, 52))} />
					{f >= 80 ? <Touch p={touch} f={f} downAt={98} /> : null}
				</div>
			</Camera>
			<div style={{ position: 'absolute', left: 0, right: 0, bottom: 64, display: 'flex', justifyContent: 'center', opacity: 1 - leave }}>
				<SerifLine f={f} text='Copy here. Paste anywhere.' start={78} size={64} accent={['anywhere.']} />
			</div>
		</AbsoluteFill>
	);
}

/** A fingertip: a soft disc that presses at downAt. */
function Touch({ p, f, downAt, up }: { p: Pt; f: number; downAt?: number; up?: number }) {
	const pressed = downAt !== undefined && f >= downAt && f < (up ?? downAt + 6);
	const ring = downAt !== undefined ? ease(f, downAt, downAt + 14, OUT) : 1;
	return (
		<div style={{ position: 'absolute', left: p.x - 28, top: p.y - 28, width: 56, height: 56 }}>
			<div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'rgba(255,255,255,0.28)', border: '2px solid rgba(255,255,255,0.75)', boxShadow: '0 6px 20px rgba(0,0,0,0.4)', transform: `scale(${pressed ? 0.78 : 1})` }} />
			{downAt !== undefined && f >= downAt && ring < 1 ? <div style={{ position: 'absolute', inset: -30 * ring, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.7)', opacity: 1 - ring }} /> : null}
		</div>
	);
}

/* ============ 7 · knowledge base: PDFs fly in, get indexed, and answer with a source ============ */
const DOCS = [
	{ img: 'lease-agreement', name: 'Lease agreement.pdf', chunks: 12 },
	{ img: 'invoice-1042', name: 'Invoice 1042.pdf', chunks: 6 },
	{ img: 'tax-summary-2026', name: 'Tax summary 2026.pdf', chunks: 9 },
	{ img: 'product-roadmap-2027', name: 'Product roadmap 2027.pdf', chunks: 15 },
];
const KB_Q = 'When is rent due on my lease?';
const KB_A = 'Monthly, in advance — on or before the 5th of each month.';
export function KbScene() {
	const f = useF();
	const enter = spring({ frame: f, fps, config: { damping: 24, stiffness: 120 } });
	const listC = world(326, 560);
	const askC = world(934, 610);
	const cam = camAt(f, [
		[0, { s: 1.0, cx: 960, cy: 540 }],
		[16, { s: 1.0, cx: 960, cy: 540 }],
		[46, { s: 1.5, cx: listC.x + 40, cy: listC.y - 20 }],
		[92, { s: 1.5, cx: listC.x + 40, cy: listC.y - 20 }],
		[122, { s: 1.38, cx: askC.x, cy: askC.y }],
		[180, { s: 1.42, cx: askC.x, cy: askC.y }],
	]);
	const land = (k: number) => 40 + k * 9;
	const typed = Math.max(0, Math.min(KB_Q.length, Math.floor((f - 104) * 1.6)));
	const ans = Math.max(0, Math.min(KB_A.length, Math.floor((f - 132) * 2.2)));
	const leave = ease(f, 172, 180, SNAP);
	const rowY = (k: number) => 502 + k * 50;
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<Camera cam={cam}>
				<div style={{ position: 'absolute', inset: 0, transform: `translateY(${(1 - enter) * 220}px)`, opacity: Math.min(1, enter * 1.6) * (1 - leave) }}>
					<BrowserWindow src={ui('agent-kb-dark')} url='files.costop.in/admin?section=agent'>
						{/* the file list: four PDFs, each indexed on the device */}
						<div style={{ position: 'absolute', left: 150 * WK, top: 456 * WK, width: 352 * WK, height: 196 * WK + 50, background: '#0e0e10', borderRadius: 12 }} />
						<div style={{ position: 'absolute', left: 166 * WK, top: 466 * WK, fontFamily: MONO, fontSize: 12 * WK, letterSpacing: '0.08em', color: '#8a8a93' }}>
							{DOCS.filter((_, k) => f >= land(k)).length}/4 FILES · {f >= 100 ? 'INDEXED ON THIS DEVICE' : 'INDEXING…'}
						</div>
						{DOCS.map((d, k) => {
							if (f < land(k)) return null;
							const inT = ease(f, land(k), land(k) + 8, OUT);
							const prog = ease(f, land(k) + 4, land(k) + 34);
							return (
								<div key={d.name} style={{ position: 'absolute', left: 160 * WK, top: rowY(k) * WK, width: 332 * WK, height: 42 * WK, borderRadius: 10 * WK, background: 'rgba(255,255,255,0.04)', border: `1px solid ${prog >= 1 ? 'rgba(34,197,94,0.35)' : 'rgba(255,255,255,0.08)'}`, display: 'flex', alignItems: 'center', gap: 10 * WK, padding: `0 ${10 * WK}px`, opacity: inT, transform: `translateX(${(1 - inT) * 30}px)`, fontFamily: APP_FONT, fontSize: 13.5 * WK, color: '#e4e4e7' }}>
									<span style={{ width: 20 * WK, height: 24 * WK, borderRadius: 4, background: '#ef4444', color: '#fff', fontSize: 7 * WK, fontWeight: 700, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 2 }}>PDF</span>
									<span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden' }}>{d.name}</span>
									{prog < 1 ? (
										<span style={{ width: 60 * WK, height: 5 * WK, borderRadius: 3, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
											<span style={{ display: 'block', width: `${prog * 100}%`, height: '100%', background: D.accent }} />
										</span>
									) : (
										<span style={{ color: '#86efac', fontSize: 12 * WK }}>✓ {d.chunks} chunks</span>
									)}
								</div>
							);
						})}
						{/* ask about the documents */}
						<div style={{ position: 'absolute', left: 523 * WK, top: 510 * WK, width: 822 * WK, height: 390 * WK, background: '#0e0e10', borderRadius: 16 * WK, border: '1px solid rgba(255,255,255,0.1)', padding: `${18 * WK}px ${20 * WK}px`, fontFamily: APP_FONT, color: '#e4e4e7' }}>
							<div style={{ fontFamily: MONO, fontSize: 12 * WK, letterSpacing: '0.08em', color: '#8a8a93' }}>ASK YOUR DOCUMENTS</div>
							<div style={{ fontSize: 18 * WK, fontWeight: 600, marginTop: 4 * WK }}>Knowledge base · 4 PDFs · on this device</div>
							{f >= 104 ? (
								<div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 22 * WK }}>
									<div style={{ padding: `${10 * WK}px ${16 * WK}px`, borderRadius: 16 * WK, background: '#27272a', fontSize: 16 * WK }}>
										{KB_Q.slice(0, typed)}
									</div>
								</div>
							) : null}
							{f >= 126 && f < 134 ? <div style={{ marginTop: 14 * WK, fontSize: 14 * WK, color: '#86efac' }}>Searching 42 chunks…</div> : null}
							{f >= 132 ? (
								<div style={{ marginTop: 16 * WK, fontSize: 17 * WK, lineHeight: 1.5 }}>
									{KB_A.slice(0, ans)}
									{f >= 158 ? (
										<div style={{ display: 'inline-flex', marginTop: 12 * WK, padding: `${5 * WK}px ${12 * WK}px`, borderRadius: 999, border: '1px solid rgba(255,255,255,0.18)', fontSize: 13 * WK, color: '#d4d4d8', opacity: ease(f, 158, 164), gap: 6 }}>
											📄 Lease agreement.pdf · §2 Rent
										</div>
									) : null}
								</div>
							) : null}
						</div>
					</BrowserWindow>
				</div>
				{DOCS.map((d, k) => {
					const a = 8 + k * 9;
					const t = ease(f, a, land(k), OUT);
					if (f < a || f >= land(k) + 2) return null;
					const target = world(330, rowY(k) + 21);
					const from = { x: 2050 + k * 40, y: 160 + k * 150 };
					const x = lerp(from.x, target.x, t);
					const y = lerp(from.y, target.y, t) - Math.sin(t * Math.PI) * 140;
					const s = lerp(1, 0.12, t);
					return (
						<div key={d.img} style={{ position: 'absolute', left: x - 120, top: y - 170, width: 240, height: 340, transform: `scale(${s}) rotate(${lerp(14 - k * 7, 0, t)}deg)`, borderRadius: 8, overflow: 'hidden', boxShadow: '0 30px 80px rgba(0,0,0,0.6)', background: '#fff' }}>
							<Img src={staticFile(`kb/${d.img}.png`)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} />
						</div>
					);
				})}
			</Camera>
			<div style={{ position: 'absolute', left: 0, right: 0, top: 70, display: 'flex', justifyContent: 'center', opacity: 1 - leave }}>
				<SerifLine f={f} text='Your own knowledge base.' start={S(41.5 - 38.5)} size={58} accent={['knowledge']} />
			</div>
			<Disclaimer opacity={ease(f, 100, 110)} />
		</AbsoluteFill>
	);
}

/* ============ 8 · real motion: tools open beside each other, the divider is dragged, the phone sheet pulls up ============ */
type Ptr = { t: number; x: number; y: number; down: boolean };
const ptrAt = (log: Ptr[], t: number): Ptr => {
	let lo = 0;
	let hi = log.length - 1;
	if (t <= log[0].t) return log[0];
	if (t >= log[hi].t) return log[hi];
	while (hi - lo > 1) {
		const m = (lo + hi) >> 1;
		if (log[m].t <= t) lo = m;
		else hi = m;
	}
	const a = log[lo];
	const b = log[hi];
	const k = (t - a.t) / Math.max(1e-6, b.t - a.t);
	return { t, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), down: a.down };
};
/** Segments of a recording: [scene frame it starts, video second, playback rate, frames]. */
type Seg = { at: number; from: number; rate: number; len: number; label: string };
const DESK: Seg[] = [
	{ at: 0, from: 1.9, rate: 2, len: 50, label: 'Files + Agentic' },
	{ at: 50, from: 5.25, rate: 1.6, len: 52, label: 'Drag to resize' },
	{ at: 102, from: 10.3, rate: 2, len: 70, label: 'Files + Terminal' },
];
const MOB: Seg[] = [
	{ at: 176, from: 1.6, rate: 1.6, len: 56, label: 'On a phone, tools open in a sheet' },
	{ at: 232, from: 8.45, rate: 1.5, len: 38, label: 'Pull it up' },
];
const segAt = (segs: Seg[], f: number) => [...segs].reverse().find((s) => f >= s.at) ?? segs[0];
const vtime = (s: Seg, f: number) => s.from + ((f - s.at) / 30) * s.rate;

export function SplitScene() {
	const f = useF();
	const desk = segAt(DESK, f);
	const vt = vtime(desk, Math.min(f, desk.at + desk.len));
	const p = ptrAt(SPLIT.pointer as Ptr[], vt);
	// the camera follows the real pointer, closer in on the rail and the divider
	const follow = (t: number) => {
		const q = ptrAt(SPLIT.pointer as Ptr[], t);
		return world(q.x, q.y);
	};
	const sm = [-0.5, -0.25, 0, 0.25, 0.5].map((d) => follow(vt + d * desk.rate * 0.6)).reduce((a, b) => ({ x: a.x + b.x / 5, y: a.y + b.y / 5 }), { x: 0, y: 0 });
	const zoomFor = (t: number) => (t < 2.9 ? 1.55 : t < 4.9 ? 1.12 : t < 8.4 ? 1.45 : t < 11.6 ? 1.35 : 1.25);
	const s = lerp(zoomFor(vtime(desk, f - 6)), zoomFor(vt), 0.5);
	const cam: Cam = { s: lerp(1, s, ease(f, 0, 10)), cx: lerp(960, sm.x, 0.62), cy: lerp(540, sm.y, 0.5) };
	const toPhone = ease(f, 170, 190, SNAP);
	const cur = toScreen(world(p.x, p.y), cam);
	const deskOn = f < 192;
	const mob = segAt(MOB, f);
	const mvt = vtime(mob, Math.min(f, mob.at + mob.len));
	const mp = ptrAt(SHEET.pointer as Ptr[], mvt);
	const phoneRise = spring({ frame: f - 172, fps, config: { damping: 22, stiffness: 120 } });
	const phoneScale = 1.0;
	const phoneX = 960 - (PHONE.w + 24) / 2;
	const phoneY = lerp(1150, 92, phoneRise);
	const label = f < 172 ? desk.label : mob.label;
	const labelAt = f < 172 ? desk.at : mob.at;
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			{deskOn ? (
				<div style={{ position: 'absolute', inset: 0, transform: `scale(${lerp(1, 0.6, toPhone)}) translateX(${-700 * toPhone}px)`, opacity: 1 - 0.7 * toPhone, filter: `blur(${toPhone * 6}px)` }}>
					<Camera cam={cam}>
						<BrowserWindow src='' url={vt < 10.5 ? 'files.costop.in/admin?path=Notes' : 'files.costop.in/admin?path=Notes · Terminal beside'}>
							{DESK.map((sg) => (
								<Seq key={sg.at} from={sg.at} dur={sg.len + (sg.at === 102 ? 90 : 0)}>
									<OffthreadVideo muted src={staticFile('motion/split.mp4')} startFrom={Math.round(sg.from * 60)} playbackRate={sg.rate} style={{ width: WIN.w, height: 900 * WK, display: 'block' }} />
								</Seq>
							))}
						</BrowserWindow>
					</Camera>
					{f < 172 ? <Cursor f={f} p={cur} name='You' color={D.accentDeep} clicks={[]} opacity={ease(f, 0, 6)} /> : null}
					{f < 172 && p.down ? <div style={{ position: 'absolute', left: cur.x - 22, top: cur.y - 22, width: 44, height: 44, borderRadius: '50%', border: `2px solid ${D.accent}`, opacity: 0.7 }} /> : null}
				</div>
			) : null}
			{f >= 170 ? (
				<Phone src='' x={phoneX} y={phoneY} scale={phoneScale}>
					{MOB.map((sg) => (
						<Seq key={sg.at} from={sg.at} dur={sg.len + (sg.at === 232 ? 60 : 0)}>
							<OffthreadVideo muted src={staticFile('motion/sheet.mp4')} startFrom={Math.round(sg.from * 60)} playbackRate={sg.rate} style={{ width: PHONE.w, height: PHONE.h, display: 'block' }} />
						</Seq>
					))}
					{f >= 176 ? <Touch p={{ x: (mp.x * PHONE.w) / 390, y: (mp.y * PHONE.h) / 844 }} f={f} downAt={mp.down ? f - 1 : undefined} up={mp.down ? f + 1 : undefined} /> : null}
				</Phone>
			) : null}
			<div style={{ position: 'absolute', left: 0, right: f >= 172 ? 980 : 0, bottom: f >= 172 ? 500 : 30, display: 'flex', justifyContent: f >= 172 ? 'flex-end' : 'center' }}>
				<Pill key={label} opacity={ease(f, labelAt, labelAt + 6)} style={{ background: 'rgba(9,9,11,0.88)', fontSize: 22 }}>
					{label}
				</Pill>
			</div>
		</AbsoluteFill>
	);
}

/* ============ 9 · hosting: three apps running; open one, it comes up, and the link reaches every device ============ */
const STATES = [
	{ at: 48, text: 'Pulling', c: '#60a5fa' },
	{ at: 60, text: 'Starting', c: '#fbbf24' },
	{ at: 72, text: 'Running', c: D.accent },
];
export function HostScene() {
	const f = useF();
	const enter = spring({ frame: f, fps, config: { damping: 24, stiffness: 120 } });
	const detail = f >= 44;
	const running = world(290, 345);
	const manage = world(415, 555);
	const badge = world(378, 139);
	const cam = detail
		? camAt(f, [
				[44, { s: 1.9, cx: badge.x - 40, cy: badge.y + 30 }],
				[84, { s: 1.75, cx: badge.x - 30, cy: badge.y + 30 }],
				[104, { s: 0.92, cx: 960, cy: 600 }],
			])
		: camAt(f, [
				[0, { s: 1.0, cx: 960, cy: 540 }],
				[16, { s: 1.55, cx: running.x + 60, cy: running.y + 60 }],
				[30, { s: 1.4, cx: manage.x, cy: manage.y - 60 }],
			]);
	const count = Math.min(3, Math.floor(ease(f, 6, 20) * 3.99));
	const st = [...STATES].reverse().find((s) => f >= s.at) ?? STATES[0];
	const cursor = pathAt(f, [
		[0, toScreen(world(700, 700), cam)],
		[34, toScreen(manage, cam)],
		[44, toScreen(manage, cam)],
	]);
	const fly = ease(f, 96, 120, OUT);
	const devices = [
		{ name: 'Laptop · Office', x: 330, y: 820 },
		{ name: 'Phone · on 4G', x: 960, y: 890 },
		{ name: 'Friend · Berlin', x: 1590, y: 820 },
	];
	const card = { x: 960, y: 640 };
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<Camera cam={cam}>
				<div style={{ position: 'absolute', inset: 0, transform: `translateY(${(1 - enter) * 200}px)`, opacity: Math.min(1, enter * 1.5) * (1 - 0.65 * fly) }}>
					<BrowserWindow src={ui(detail ? 'deployed-dark' : 'hosting-dark')} url={detail ? 'files.costop.in/deployed/younode-site' : 'files.costop.in/host'}>
						{!detail ? <div style={{ position: 'absolute', left: 160 * WK, top: 326 * WK, width: 60 * WK, height: 44 * WK, background: '#0f0f11', fontFamily: APP_FONT, fontSize: 30 * WK, color: '#fafafa', fontWeight: 500 }}>{count}</div> : null}
						{detail ? (
							<div style={{ position: 'absolute', left: 340 * WK, top: 128 * WK, height: 22 * WK, padding: `0 ${9 * WK}px`, borderRadius: 99, background: '#0f1a13', border: `1px solid ${st.c}66`, display: 'flex', alignItems: 'center', gap: 5 * WK, fontFamily: APP_FONT, fontWeight: 600, fontSize: 12.5 * WK, color: st.c, boxShadow: st.text === 'Running' ? `0 0 ${12 + 10 * Math.sin(f / 4)}px rgba(34,197,94,0.6)` : 'none' }}>
								<span style={{ width: 6 * WK, height: 6 * WK, borderRadius: 9, background: st.c }} />
								{st.text}
							</div>
						) : null}
					</BrowserWindow>
				</div>
			</Camera>
			{!detail ? <Cursor f={f} p={cursor} name='You' color={D.accentDeep} clicks={[38]} opacity={ease(f, 2, 8)} /> : null}
			{f >= 96 ? (
				<>
					<svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
						{devices.map((d, k) => {
							const t = ease(f, 104 + k * 4, 120 + k * 4, OUT);
							return <path key={d.name} d={`M${card.x} ${card.y} Q ${(card.x + d.x) / 2} ${card.y + 40} ${d.x} ${d.y - 30}`} fill='none' stroke={D.accent} strokeWidth={2.5} strokeDasharray='8 10' strokeDashoffset={-f * 2} pathLength={undefined} opacity={0.8 * t} />;
						})}
					</svg>
					{devices.map((d, k) => {
						const t = spring({ frame: f - (110 + k * 4), fps, config: { damping: 14, stiffness: 170 } });
						return (
							<div key={d.name} style={{ position: 'absolute', left: d.x, top: d.y, transform: `translate(-50%, -50%) scale(${Math.min(1, t)})`, opacity: Math.min(1, t), padding: '12px 20px', borderRadius: 999, background: '#111113', border: '1px solid rgba(255,255,255,0.16)', fontFamily: APP_FONT, fontSize: 22, color: '#e4e4e7', whiteSpace: 'nowrap' }}>
								<span style={{ color: D.accent }}>●</span> {d.name}
							</div>
						);
					})}
					<div style={{ position: 'absolute', left: card.x, top: card.y, transform: `translate(-50%, -50%) scale(${lerp(0.6, 1, fly)})`, opacity: Math.min(1, fly * 3), padding: '22px 30px', borderRadius: 20, background: '#111113', border: '1px solid rgba(34,197,94,0.55)', boxShadow: '0 30px 90px rgba(0,0,0,0.7), 0 0 60px rgba(34,197,94,0.15)', fontFamily: MONO, fontSize: 30, color: '#fafafa', whiteSpace: 'nowrap' }}>
						<div style={{ fontFamily: APP_FONT, fontSize: 18, color: '#86efac', marginBottom: 8 }}>● Running · public link</div>
						apps.costop.in/hosted/younode-site
					</div>
					<div style={{ position: 'absolute', left: 0, right: 0, top: 230 }}>
						<SerifLine f={f} text='Reach it from anywhere.' start={98} size={70} accent={['anywhere.']} />
					</div>
				</>
			) : null}
		</AbsoluteFill>
	);
}

/* ============ 11 · privacy: your data stays at your place, and reaches you anywhere ============ */
const GLOBE = (() => {
	const pts: { lat: number; lon: number }[] = [];
	const n = 1100;
	for (let i = 0; i < n; i++) {
		const y = 1 - (2 * (i + 0.5)) / n;
		pts.push({ lat: Math.asin(y), lon: (i * Math.PI * (3 - Math.sqrt(5))) % (Math.PI * 2) });
	}
	return pts;
})();
const PINS = [
	{ name: 'Laptop · Office', lat: 0.35, lon: -1.9, at: 140 },
	{ name: 'Phone · Tokyo', lat: 0.6, lon: 2.4, at: 150 },
	{ name: 'Tablet · Berlin', lat: 0.9, lon: 0.25, at: 160 },
	{ name: 'Friend · São Paulo', lat: -0.4, lon: -0.8, at: 170 },
];
export function PrivacyScene() {
	const f = useF();
	const tileIn = spring({ frame: f - 2, fps, config: { damping: 16, stiffness: 130 } });
	const house = ease(f, 60, 92, OUT);
	const lock = spring({ frame: f - 72, fps, config: { damping: 10, stiffness: 220, mass: 0.6 } });
	const pull = ease(f, 120, 150, SNAP);
	const globeIn = ease(f, 124, 160, OUT);
	const R = 400;
	const C = { x: 960, y: lerp(560, 600, pull) };
	const rot = f * 0.008 + 0.6;
	const proj = (lat: number, lon: number) => {
		const x = Math.cos(lat) * Math.sin(lon + rot);
		const z = Math.cos(lat) * Math.cos(lon + rot);
		const y = Math.sin(lat);
		const tilt = 0.32;
		const y2 = y * Math.cos(tilt) - z * Math.sin(tilt);
		const z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
		return { x: C.x + x * R, y: C.y - y2 * R, z: z2 };
	};
	const tileS = lerp(1.25, 0.7, pull);
	const fade = ease(f, 214, 225);
	const lines = [
		{ text: 'Your own private drive.', at: 4, out: 58 },
		{ text: 'Your data stays at your place.', at: 64, out: 120 },
		{ text: 'Reachable from anywhere.', at: 132, out: 999 },
	];
	return (
		<AbsoluteFill style={{ opacity: 1 - fade }}>
			<Backdrop f={f} />
			<svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, opacity: globeIn }}>
				<defs>
					<radialGradient id='gl' cx='50%' cy='50%' r='50%'>
						<stop offset='0%' stopColor='rgba(34,197,94,0.10)' />
						<stop offset='100%' stopColor='rgba(34,197,94,0)' />
					</radialGradient>
				</defs>
				<circle cx={C.x} cy={C.y} r={R * 1.15} fill='url(#gl)' />
				{GLOBE.map((p, i) => {
					const q = proj(p.lat, p.lon);
					if (q.z < -0.15) return null;
					return <circle key={i} cx={q.x} cy={q.y} r={1.6 + q.z * 1.4} fill={`rgba(161,161,170,${0.12 + 0.45 * Math.max(0, q.z)})`} />;
				})}
				{PINS.map((pin) => {
					const q = proj(pin.lat, pin.lon);
					const t = ease(f, pin.at, pin.at + 18, OUT);
					if (q.z < 0) return null;
					const mx = (q.x + C.x) / 2;
					const my = Math.min(q.y, C.y) - 120;
					return (
						<g key={pin.name} opacity={t}>
							<path d={`M${q.x} ${q.y} Q ${mx} ${my} ${C.x} ${C.y}`} fill='none' stroke={D.accent} strokeWidth={2.4} strokeDasharray='6 9' strokeDashoffset={-f * 2.2} />
							<circle cx={q.x} cy={q.y} r={7} fill={D.accent} />
							<circle cx={q.x} cy={q.y} r={7 + 18 * ((f / 30) % 1)} fill='none' stroke={D.accent} opacity={1 - ((f / 30) % 1)} />
						</g>
					);
				})}
			</svg>
			{PINS.map((pin) => {
				const q = proj(pin.lat, pin.lon);
				const t = ease(f, pin.at + 4, pin.at + 16, OUT);
				if (q.z < 0) return null;
				return (
					<div key={pin.name} style={{ position: 'absolute', left: q.x + 14, top: q.y - 18, opacity: t * Math.min(1, q.z * 3), padding: '6px 14px', borderRadius: 999, background: 'rgba(9,9,11,0.85)', border: '1px solid rgba(255,255,255,0.16)', fontFamily: APP_FONT, fontSize: 19, color: '#e4e4e7', whiteSpace: 'nowrap' }}>
						{pin.name}
					</div>
				);
			})}
			{/* the node at home: Y tile, a house drawn around it, a lock */}
			<div style={{ position: 'absolute', left: C.x, top: C.y, transform: `translate(-50%, -50%) scale(${tileIn * tileS})` }}>
				<svg width={360} height={340} viewBox='0 0 360 340' style={{ overflow: 'visible' }}>
					<path d='M40 170 L180 40 L320 170 M70 145 V300 H290 V145' pathLength={1} strokeDasharray='1' strokeDashoffset={1 - house} fill='none' stroke={D.accent} strokeWidth={7} strokeLinecap='round' strokeLinejoin='round' opacity={0.9} />
					<g transform='translate(132 160)'>
						<rect width='96' height='96' rx='26' fill='#fafafa' />
						<path d='M31.5 31.5l16.5 18.6 16.5-18.6M48 50.1V67.5' fill='none' stroke={D.bg} strokeWidth='7.2' strokeLinecap='round' strokeLinejoin='round' />
						<circle cx='31.5' cy='31.5' r='6.6' fill={D.bg} />
						<circle cx='64.5' cy='31.5' r='6.6' fill={D.bg} />
						<circle cx='48' cy='67.5' r='7.2' fill={D.accent} />
					</g>
					<g transform={`translate(214 228) scale(${Math.min(1.1, lock)})`} opacity={Math.min(1, lock)}>
						<circle r='30' fill={D.accentDeep} stroke='#09090b' strokeWidth='4' />
						<rect x='-11' y='-3' width='22' height='16' rx='3' fill='#fff' />
						<path d='M-7 -3 V-9 a7 7 0 0 1 14 0 V-3' fill='none' stroke='#fff' strokeWidth='3.4' />
					</g>
				</svg>
			</div>
			{lines.map((l) =>
				f >= l.at - 2 && f < l.out + 10 ? (
					<div key={l.text} style={{ position: 'absolute', left: 0, right: 0, top: l.at >= 132 ? 86 : 150, opacity: 1 - ease(f, l.out, l.out + 8) }}>
						<SerifLine f={f} text={l.text} start={l.at} size={l.at >= 132 ? 74 : 86} accent={['private', 'your place.', 'anywhere.']} />
					</div>
				) : null,
			)}
		</AbsoluteFill>
	);
}

/* ============ 12 · the wall, and the promise word by word ============ */
const WALL = [
	'home-dark', 'files-dark', 'files-photos-dark', 'preview-photo-light', 'clipboard-dark', 'agentic-dark',
	'split-files-agentic-dark', 'dev-split-dark', 'hosting-light', 'deployed-dark', 'logs-dark', 'health-dark',
	'files-photos-light', 'agentic-mention-dark', 'split-home-terminal-dark', 'preview-pdf-dark', 'home-light', 'agent-kb-dark',
	'agentic-light', 'split-agentic-clipboard-dark', 'files-notes-light', 'dev-dark', 'clipboard-light', 'health-light',
];
const PROMISE = [
	{ at: S(69.88 - 69.5), w: 'Open source.' },
	{ at: S(71.14 - 69.5), w: 'Self-hosted.' },
	{ at: S(72.4 - 69.5), w: 'Private.' },
	{ at: S(73.54 - 69.5), w: 'Yours.' },
];
export function WallScene() {
	const f = useF();
	const cols = 6;
	const tw = 380;
	const th = 238;
	const gap = 22;
	const gridW = cols * tw + (cols - 1) * gap;
	const gridH = 4 * th + 3 * gap;
	const out = ease(f, 0, 60, OUT);
	const s = zoom(3.0, 0.8, out);
	const dim = ease(f, 6, 22);
	const word = [...PROMISE].reverse().find((x) => f >= x.at) ?? PROMISE[0];
	const wIn = ease(f, word.at, word.at + 8, OUT);
	const last = word.w === 'Yours.';
	const leave = ease(f, 134, 142, SNAP);
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<AbsoluteFill style={{ transform: `scale(${s * (1 - 0.12 * leave)}) rotate(${lerp(-4, 0, out)}deg)`, opacity: 1 - leave }}>
				<div style={{ position: 'absolute', left: 960 - gridW / 2, top: 540 - gridH / 2, width: gridW, height: gridH, display: 'grid', gridTemplateColumns: `repeat(${cols}, ${tw}px)`, gap }}>
					{WALL.map((n, i) => (
						<div key={n + i} style={{ width: tw, height: th, borderRadius: 12, overflow: 'hidden', boxShadow: '0 0 0 1px rgba(255,255,255,0.08)' }}>
							<Img src={ui(n)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top left' }} />
						</div>
					))}
				</div>
			</AbsoluteFill>
			<AbsoluteFill style={{ background: `rgba(9,9,11,${0.74 * dim})`, opacity: 1 - leave }} />
			<AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: (f >= PROMISE[0].at ? 1 : 0) * (1 - leave) }}>
				<span style={{ position: 'relative', display: 'inline-block', fontFamily: SERIF, fontSize: 170, color: D.ink, letterSpacing: '-0.03em', lineHeight: 1.1 }}>
					<span style={{ position: 'absolute', inset: '6% -30px 0% -30px', background: last ? D.accentDeep : 'rgba(34,197,94,0.2)', border: last ? 'none' : '1.5px solid rgba(34,197,94,0.55)', borderRadius: 24, transform: `scaleX(${lerp(0.7, 1, wIn)})`, opacity: wIn }} />
					<span key={word.w} style={{ position: 'relative', display: 'inline-block', fontStyle: 'italic', opacity: wIn, filter: `blur(${(1 - wIn) * 10}px)`, transform: `translateY(${(1 - wIn) * 34}px)` }}>
						{word.w}
					</span>
				</span>
			</AbsoluteFill>
			<div style={{ position: 'absolute', left: 0, right: 0, bottom: 150, display: 'flex', justifyContent: 'center', gap: 26, opacity: dim * (1 - leave) }}>
				{PROMISE.map((p) => (
					<span key={p.w} style={{ fontFamily: APP_FONT, fontSize: 24, color: f >= p.at ? '#e4e4e7' : 'rgba(255,255,255,0.25)', fontWeight: 500 }}>
						{p.w.replace('.', '')}
					</span>
				))}
			</div>
		</AbsoluteFill>
	);
}

/* ============ 13 · end card: the mark draws, the name is said, GitHub lights up ============ */
export function EndScene() {
	const f = useF();
	const T = 190;
	const tileIn = spring({ frame: f - 2, fps, config: { damping: 16, stiffness: 140 } });
	const draw = ease(f, 6, 22, OUT);
	const node = (start: number) => spring({ frame: f - start, fps, config: { damping: 11, stiffness: 180, mass: 0.6 } });
	const ripple = ease(f, 16, 46, OUT);
	const lock = spring({ frame: f - 18, fps, config: { damping: 200, stiffness: 80 } });
	const word = ease(f, 22, 36, OUT);
	const urls = ease(f, 40, 56, OUT);
	const gh = ease(f, S(76.86 - 74.5), S(76.86 - 74.5) + 14, OUT);
	const handle = ease(f, S(77.74 - 74.5), S(79.0 - 74.5));
	const foot = ease(f, 60, 76, OUT);
	const fade = ease(f, 205, 225);
	const shift = -250 * lock;
	return (
		<AbsoluteFill style={{ opacity: 1 - fade }}>
			<Backdrop f={f} />
			<div style={{ position: 'absolute', left: 960 - T / 2 + shift, top: 400 - T / 2, width: T, height: T, transform: `scale(${tileIn})` }}>
				<svg width={T} height={T} viewBox='0 0 32 32' style={{ overflow: 'visible' }}>
					<rect width='32' height='32' rx='9' fill='#fafafa' />
					<path d='M10.5 10.5l5.5 6.2 5.5-6.2M16 16.7V22.5' pathLength={1} strokeDasharray='1' strokeDashoffset={1 - draw} fill='none' stroke={D.bg} strokeWidth='2.4' strokeLinecap='round' strokeLinejoin='round' />
					<circle cx='10.5' cy='10.5' r={2.2 * node(9)} fill={D.bg} />
					<circle cx='21.5' cy='10.5' r={2.2 * node(12)} fill={D.bg} />
					<circle cx='16' cy='22.5' r={4 + 12 * ripple} fill='none' stroke={D.accent} strokeWidth={0.6} opacity={f >= 16 ? 0.8 * (1 - ripple) : 0} />
					<circle cx='16' cy='22.5' r={2.4 * node(16)} fill={D.accent} />
				</svg>
			</div>
			<div style={{ position: 'absolute', left: 960 + shift + T / 2 + 48, top: 400, transform: `translateY(-54%) translateX(${(1 - word) * -24}px)`, fontFamily: SERIF, fontSize: 160, letterSpacing: '-0.03em', color: D.ink, opacity: word, filter: `blur(${(1 - word) * 12}px)`, clipPath: `inset(-20% ${(1 - word) * 100}% -20% 0)`, lineHeight: 1 }}>
				YouNode
			</div>
			<div style={{ position: 'absolute', left: 0, right: 0, top: 580, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22, opacity: urls, transform: `translateY(${(1 - urls) * 16}px)` }}>
				<div style={{ fontFamily: MONO, fontSize: 38, color: D.ink }}>files.costop.in</div>
				<div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 16, padding: '14px 26px', borderRadius: 18, background: `rgba(34,197,94,${0.1 * gh})`, border: `1.5px solid rgba(34,197,94,${0.6 * gh})`, transform: `scale(${lerp(1, 1.08, gh)})` }}>
					<svg width='34' height='34' viewBox='0 0 24 24' fill={gh > 0.5 ? '#fafafa' : D.muted}>
						<path d='M12 .5C5.7.5.5 5.7.5 12c0 5.1 3.3 9.4 7.9 10.9.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.7.8 1.2 1.9 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A11.5 11.5 0 0 0 23.5 12C23.5 5.7 18.3.5 12 .5z' />
					</svg>
					<span style={{ fontFamily: MONO, fontSize: 36, color: gh > 0.5 ? '#fafafa' : D.muted }}>
						github.com/<span style={{ color: handle > 0 ? `rgb(${lerp(161, 134, handle)},${lerp(161, 239, handle)},${lerp(170, 172, handle)})` : undefined }}>rajputshashank003</span>/younode
					</span>
				</div>
			</div>
			<div style={{ position: 'absolute', left: 0, right: 0, top: 830, textAlign: 'center', fontFamily: APP_FONT, fontSize: 22, color: 'rgba(250,250,250,0.5)', letterSpacing: '0.08em', opacity: foot }}>
				OPEN SOURCE · SELF-HOSTED · PRIVATE · ANDROID · LINUX · MACOS
			</div>
		</AbsoluteFill>
	);
}
