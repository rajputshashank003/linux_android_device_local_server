/* v4 scenes made of live recordings of the real app (capture/motion.spec.ts → public/motion/*). Timings are in 30 fps
   units (useF). Typing parts play at 2x, so the recorded 16th-note keystrokes land on the score's 32nd-note grid. */
import { AbsoluteFill, spring } from 'remotion';
import ASK from '../../public/motion/ask.json';
import CLIP_D from '../../public/motion/clip-desktop.json';
import CLIP_P from '../../public/motion/clip-phone.json';
import KB from '../../public/motion/kb.json';
import MENTION from '../../public/motion/mention.json';
import SHEET from '../../public/motion/sheet.json';
import SPLIT from '../../public/motion/split.json';
import { Backdrop, D, Disclaimer, PHONE, Pill, SNAP, SerifLine, camAt, ease, lerp, snap, useF, world, type Cam } from './kit';
import { LiveDesk, LivePhone, SEND_LABEL, hold, liveEvents, sceneFrame, type ClipData, type Seg } from './live';

const fps = 30;

/** The clip second to start a segment at so that the keystroke at clip second `keyT` lands on the 32nd-note grid. */
const onGrid = (sceneSec: number, at: number, rate: number, keyT: number, from: number) => {
	const t = sceneSec + at / 30 + (keyT - from) / rate;
	return keyT - rate * (snap(t) - sceneSec - at / 30);
};
const firstKey = (clip: ClipData, after = 0) => (clip.keys ?? []).find((k) => k.t >= after && k.key.length === 1)?.t ?? after;

const SEND_LIGHT = { bg: '#f4f4f5', ink: '#18181b' }; // Agentic composer's send button
const SEND_GREEN = { bg: '#22c55e', ink: '#052e16' }; // Home ask bar's send button

function Label({ f, text, at, until = 1e9 }: { f: number; text: string; at: number; until?: number }) {
	if (f < at || f >= until) return null;
	return (
		<div style={{ position: 'absolute', left: 0, right: 0, bottom: 34, display: 'flex', justifyContent: 'center' }}>
			<Pill key={text} opacity={ease(f, at, at + 6) * (1 - ease(f, until - 6, until))} style={{ background: 'rgba(9,9,11,0.88)', fontSize: 22 }}>
				{text}
			</Pill>
		</div>
	);
}

/* ============ 5 · clipboard: typed and saved on the laptop, it appears on the phone ============ */
export const CLIP_AT = 25.5;
const CLIP_FROM = onGrid(CLIP_AT, 0, 2, firstKey(CLIP_D as ClipData, 1.2), 0.85);
const CLIP_SEGS: Seg[] = [
	{ at: 0, from: CLIP_FROM, rate: 2, len: 84 },
	{ at: 84, from: CLIP_FROM + (84 / 30) * 2, rate: 1, len: 70 },
];
// clip second the phone's poll shows the new text: the phone clip's last new frame
const CLIP_SAVE_T = (CLIP_D as ClipData).clicks?.find((c) => /Save/.test(c.label))?.t ?? 4;
// the phone's first big picture change after the laptop saves: the polled text landing
const CLIP_RECV_T_ = ((CLIP_P as { changes?: number[] }).changes ?? []).find((t) => t > CLIP_SAVE_T + 0.05) ?? CLIP_SAVE_T + 1.5;
const CLIP_RECV_T = CLIP_RECV_T_;
// scene frame the phone shows the text, whichever segment it falls in
const CLIP_RECV_F = sceneFrame(CLIP_SEGS, CLIP_RECV_T) ?? 84;
const CLIP_BOX = (CLIP_P as { marks?: Record<string, { x: number; y: number; w: number; h: number }> }).marks?.text ?? { x: 20, y: 360, w: 350, h: 268 };
const PK = PHONE.w / 390;
export function ClipLive() {
	const f = useF();
	const text = world(470, 215);
	const shift = (c: Cam) =>
		camAt(f, [
			[0, { s: 1.62, cx: text.x, cy: text.y }],
			[60, { s: 1.62, cx: text.x + 30, cy: text.y }],
			[82, { s: 0.8, cx: 1210, cy: 560 }],
			[154, { s: 0.82, cx: 1210, cy: 560 }],
		]) ?? c;
	const phoneIn = spring({ frame: f - 66, fps, config: { damping: 22, stiffness: 120 } });
	const recv = CLIP_RECV_F;
	const glow = ease(f, recv, recv + 6) * (1 - ease(f, recv + 26, recv + 44));
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<LiveDesk f={f} clip={CLIP_D as ClipData} src='motion/clip-desktop.mp4' segs={CLIP_SEGS} zoomAt={() => 1} cam={shift} url='files.costop.in/admin?section=clipboard' />
			{f >= 62 ? (
				<div style={{ position: 'absolute', inset: 0, transform: `translateX(${(1 - phoneIn) * 700}px)` }}>
					<LivePhone f={f} clip={CLIP_P as ClipData} src='motion/clip-phone.mp4' segs={CLIP_SEGS} x={1400} y={120} scale={0.86} touches={false}>
						{/* drawn around the phone's real text box, as the recording logged it */}
						<div style={{ position: 'absolute', left: CLIP_BOX.x * PK - 3, top: CLIP_BOX.y * PK - 3, width: CLIP_BOX.w * PK + 6, height: CLIP_BOX.h * PK + 6, borderRadius: 12, boxShadow: `0 0 0 2px ${D.accent}, 0 0 40px ${D.accent}88`, opacity: glow }} />
					</LivePhone>
				</div>
			) : null}
			<div style={{ position: 'absolute', left: 0, right: 520, bottom: 70, display: 'flex', justifyContent: 'center', opacity: 1 - ease(f, 140, 150) }}>
				<SerifLine f={f} text='Copy here. Paste anywhere.' start={96} size={60} accent={['anywhere.']} />
			</div>
		</AbsoluteFill>
	);
}
/** Film second the phone shows the copied text. */
export const CLIP_RECV = CLIP_AT + CLIP_RECV_F / 30;

/* ============ 8 · every tool side by side: Agentic opens beside Files, the divider moves, Terminal swaps in; then the phone sheet ============ */
export const SPLIT_AT = 44.5;
const SP = SPLIT as ClipData;
const SP_DOWNS = SP.pointer.filter((p, i) => p.down && (i === 0 || !SP.pointer[i - 1].down)).map((p) => p.t);
const SP_UPS = SP.pointer.filter((p, i) => !p.down && i > 0 && SP.pointer[i - 1].down).map((p) => p.t);
const DRAG = [SP_DOWNS[1] - 0.25, SP_UPS[1] + 0.12]; // the divider drag, played at real speed: the capture has ~70 frames/s there
const SA1 = ((DRAG[0] - 1.5) / 1.5) * 30;
const SA2 = (DRAG[1] - DRAG[0]) * 30;
const SPLIT_B_AT = SA1 + SA2;
const SPLIT_B_FROM = onGrid(SPLIT_AT, SPLIT_B_AT, 2, firstKey(SP, SP_DOWNS[3] ?? 10), (SP_DOWNS[2] ?? 7.46) - 0.45);
// Rates are multiples of 0.5: on 120 fps clips each film frame then advances a whole number of clip frames (1.35x
// or 1.8x advanced 1,1,2,... and the picture juddered under the smooth cursor).
const SPLIT_SEGS: Seg[] = [
	{ at: 0, from: 1.5, rate: 1.5, len: SA1 }, // Agentic opens beside Files
	{ at: SA1, from: DRAG[0], rate: 1, len: SA2, cut: true }, // the divider is dragged, at real speed
	{ at: SPLIT_B_AT, from: SPLIT_B_FROM, rate: 2, len: 176 - SPLIT_B_AT }, // Terminal swaps in; ls, uname -m
];
const SHEET_SEGS: Seg[] = [{ at: 172, from: 0.6, rate: 2, len: 106 }];
const splitZoom = (t: number) => (t < SP_DOWNS[0] + 0.5 ? 1.42 : t < DRAG[0] ? 1.08 : t < DRAG[1] + 0.3 ? 1.3 : t < SP_DOWNS[2] + 0.4 ? 1.3 : t < SP_DOWNS[3] - 0.2 ? 1.04 : 1.38);
export function SplitLive() {
	const f = useF();
	const away = ease(f, 166, 184, SNAP);
	const phoneRise = spring({ frame: f - 168, fps, config: { damping: 22, stiffness: 120 } });
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			{f < 186 ? (
				<div style={{ position: 'absolute', inset: 0, transform: `scale(${lerp(1, 0.7, away)}) translateX(${-600 * away}px)`, opacity: 1 - 0.8 * away, filter: `blur(${away * 6}px)` }}>
					<LiveDesk f={f} clip={SPLIT as ClipData} src='motion/split.mp4' segs={SPLIT_SEGS} zoomAt={splitZoom} pull={0.45} spread={34} url='files.costop.in/admin?path=Notes' />
				</div>
			) : null}
			{f >= 166 ? (
				<LivePhone f={f} clip={SHEET as ClipData} src='motion/sheet.mp4' segs={SHEET_SEGS} x={960 - 212} y={lerp(1150, 96, phoneRise)} />
			) : null}
			<Label f={f} text='Agentic, beside your files' at={10} until={SA1} />
			<Label f={f} text='Drag to resize' at={SA1 + 2} until={SPLIT_B_AT} />
			<Label f={f} text='A real terminal, beside them' at={SPLIT_B_AT + 4} until={166} />
			<div style={{ position: 'absolute', left: 1240, top: 0, bottom: 0, display: 'flex', alignItems: 'center', opacity: ease(f, 190, 200) }}>
				<Pill style={{ background: 'rgba(9,9,11,0.88)', fontSize: 22 }}>{f < 240 ? 'On a phone, tools open in a sheet' : 'Pull it up'}</Pill>
			</div>
		</AbsoluteFill>
	);
}

/* ============ 6 · agent: ask from Home, it opens in Agentic and answers; then @clip pulls in the clipboard ============ */
export const AGENT_AT = 30.5;
const H = 12; // frames each send holds while its flourish plays
const ASK_K = firstKey(ASK as ClipData, 1);
const ASK_SEND = (ASK as ClipData).clicks?.filter((c) => SEND_LABEL.test(c.label)) ?? [];
const [C1, C2] = [ASK_SEND[0]?.t ?? 5.25, ASK_SEND[1]?.t ?? 7.18];
const ASK_FROM = onGrid(AGENT_AT, 0, 2, ASK_K, ASK_K - 0.3);
const A1 = ((C1 + 0.05 - ASK_FROM) / 2) * 30;
const A2 = ((C2 - C1) / 2.5) * 30;
const MENTION_AT = 149; // a clean cut on the beat at 35.46 s
const AGENT_LEN = 255;
const AGENT_SEGS: Seg[] = [
	{ at: 0, from: ASK_FROM, rate: 2, len: A1 }, // Home: type the question (2x), press send
	hold(A1, C1 + 0.05, H),
	{ at: A1 + H, from: C1 + 0.05, rate: 2.5, len: A2, cut: true }, // the real hand-over: Agentic opens with it as a draft, press Send
	hold(A1 + H + A2, C2 + 0.05, H),
	{ at: A1 + 2 * H + A2, from: C2 + 0.05, rate: 2, len: MENTION_AT + 10 - (A1 + 2 * H + A2), cut: true }, // the answer lands
];
const M = MENTION as ClipData;
const M_KEY = M.keys?.find((k) => k.key === '@')?.t ?? 3.45;
const M_PICK = M.clicks?.find((c) => !c.label)?.t ?? 5.72;
const M_SEND = M.clicks?.find((c) => SEND_LABEL.test(c.label))?.t ?? 7.05;
const M_FROM = onGrid(AGENT_AT, MENTION_AT, 2, M_KEY, M_KEY - 0.25);
const M1 = ((M_PICK + 0.13 - M_FROM) / 2) * 30;
const M2 = ((M_SEND + 0.05 - (M_PICK + 0.13)) / 2) * 30;
const MENTION_SEGS: Seg[] = [
	{ at: MENTION_AT, from: M_FROM, rate: 2, len: M1 }, // "@clip" typed, the menu opens, Commands picked
	{ at: MENTION_AT + M1, from: M_PICK + 0.13, rate: 2, len: M2 + 4 },
	{ at: MENTION_AT + M1 + M2, from: M_SEND + 0.05, rate: 2, len: AGENT_LEN - (MENTION_AT + M1 + M2) }, // sent: the answer cites clipboard entries
];
const askZoom = (t: number) => (t < C1 + 0.3 ? 1.5 : t < C2 + 0.3 ? 1.32 : 1.3);
const askFocus = (t: number) => (t > C2 + 0.3 ? { x: 900, y: 300 } : null);
const mentionZoom = (t: number) => (t < M_PICK + 0.3 ? 1.4 : t < M_SEND + 0.3 ? 1.3 : 1.32);
const mentionFocus = (t: number) => (t > M_SEND + 0.3 ? { x: 900, y: 260 } : null);
export function AgentLive() {
	const f = useF();
	const second = f >= MENTION_AT;
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			{!second ? (
				<LiveDesk f={f} clip={ASK as ClipData} src='motion/ask.mp4' segs={AGENT_SEGS} zoomAt={askZoom} focusAt={askFocus} url={f < A1 + H ? 'files.costop.in/home' : 'files.costop.in/agentic'} send={f < A1 + H ? SEND_GREEN : SEND_LIGHT} />
			) : null}
			{second ? (
				<div style={{ position: 'absolute', inset: 0, transform: `scale(${1.04 - 0.04 * ease(f, MENTION_AT, MENTION_AT + 10)})` }}>
					<LiveDesk f={f} clip={M} src='motion/mention.mp4' segs={MENTION_SEGS} zoomAt={mentionZoom} focusAt={mentionFocus} url='files.costop.in/agentic' />
				</div>
			) : null}
			<Label f={f} text='Ask from Home' at={4} until={A1 + H} />
			<Label f={f} text='Answers from your own notes' at={A1 + 2 * H + A2 + 10} until={MENTION_AT} />
			<Label f={f} text='@clip adds your clipboard' at={MENTION_AT + 6} until={AGENT_LEN} />
			<Disclaimer opacity={ease(f, 60, 70) * (1 - ease(f, AGENT_LEN - 10, AGENT_LEN))} />
		</AbsoluteFill>
	);
}

/* ============ 7 · knowledge base: attach PDFs, ask, the answer cites the lease ============ */
export const KB_AT = 39;
const KB_LEN = 165;
const K = KB as ClipData;
const KB_K = firstKey(K, 3);
const KB_MSG = K.clicks?.find((c) => c.label === 'Message')?.t ?? 5.64;
const KB_SEND = K.clicks?.find((c) => SEND_LABEL.test(c.label))?.t ?? 9.5;
const K1 = ((KB_MSG + 0.1 - 0.5) / 3) * 30;
const KB_FROM2 = onGrid(KB_AT, K1, 2, KB_K, KB_MSG + 0.1);
const KB_TYPED = (K.keys ?? []).filter((k) => k.key.length === 1).slice(-1)[0]?.t ?? 8.47;
const K2 = ((KB_TYPED + 0.15 - KB_FROM2) / 2) * 30;
const K3 = ((KB_SEND + 0.05 - (KB_TYPED + 0.15)) / 2) * 30;
const KB_SEGS: Seg[] = [
	{ at: 0, from: 0.5, rate: 3, len: K1 }, // paperclip, three PDFs attached
	{ at: K1, from: KB_FROM2, rate: 2, len: K2 }, // the question typed
	{ at: K1 + K2, from: KB_TYPED + 0.15, rate: 2, len: K3 },
	hold(K1 + K2 + K3, KB_SEND + 0.05, H),
	{ at: K1 + K2 + K3 + H, from: KB_SEND + 0.05, rate: 2, len: KB_LEN - (K1 + K2 + K3 + H), cut: true },
];
const kbZoom = (t: number) => (t < KB_MSG ? 1.36 : t < KB_SEND + 0.3 ? 1.42 : 1.32);
const kbFocus = (t: number) => (t > KB_SEND + 0.3 ? { x: 900, y: 250 } : null);
export function KbLive() {
	const f = useF();
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<LiveDesk f={f} clip={K} src='motion/kb.mp4' segs={KB_SEGS} zoomAt={kbZoom} focusAt={kbFocus} url='files.costop.in/agentic' send={SEND_LIGHT} />
			<Label f={f} text='Attach PDFs from your drive' at={6} until={K1} />
			<Label f={f} text='Answers cite your documents' at={K1 + K2 + K3 + H + 10} until={KB_LEN} />
			<Disclaimer opacity={ease(f, 100, 110)} />
		</AbsoluteFill>
	);
}

/** Every keystroke, click and send these scenes show, in film seconds. */
export const LIVE_EVENTS = [
	liveEvents(CLIP_AT, CLIP_SEGS, CLIP_D as ClipData),
	liveEvents(AGENT_AT, AGENT_SEGS, ASK as ClipData),
	liveEvents(AGENT_AT, MENTION_SEGS, MENTION as ClipData),
	liveEvents(KB_AT, KB_SEGS, KB as ClipData),
	liveEvents(SPLIT_AT, SPLIT_SEGS, SPLIT as ClipData),
	liveEvents(SPLIT_AT, SHEET_SEGS, SHEET as ClipData),
];
