import { AbsoluteFill, Audio, Easing, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { APP_FONT, C, MONO, SERIF } from './brand';

/* 5.5 s style draft: headline → the real YouNode Home rises → cursor clicks the Ask bar, camera pushes in,
   a prompt types → Send → the window folds into the logo tile → "YouNode" + files.costop.in. */
export const DRAFT_FRAMES = 165;

// The captured screen (public/ui/home.png, 1440×900 CSS px at 2×) shown in a browser window
const WIN_W = 1360;
const K = WIN_W / 1440;
const BAR_H = 40;
const WIN_H = 900 * K + BAR_H;
const WIN_X = (1920 - WIN_W) / 2;
const WIN_Y = (1080 - WIN_H) / 2;
// Ask bar parts in the capture's CSS px (public/ui/home-boxes.json)
const ASK = { x: 146, y: 229.9, w: 720, h: 58, r: 20 };
const INPUT_X = 192;
const SEND = { x: 816, y: 237.9, s: 42, r: 14 };
const PROMPT = 'Summarize my notes from today';

const world = (x: number, y: number) => ({ x: WIN_X + x * K, y: WIN_Y + BAR_H + y * K });
const ASK_CENTER = world(ASK.x + ASK.w / 2, ASK.y + ASK.h / 2);
const SEND_CENTER = world(SEND.x + SEND.s / 2, SEND.y + SEND.s / 2);
const CLICK_POINT = world(330, ASK.y + ASK.h / 2);
const REST_POINT = world(900, ASK.y + ASK.h + 52);
const TILE_SCALE = 0.135; // the window ends as a 1360 × 0.135 ≈ 184 px square tile
const TILE = WIN_W * TILE_SCALE;

const SMOOTH = Easing.bezier(0.45, 0, 0.2, 1);
const OUT = Easing.bezier(0.16, 1, 0.3, 1);
const ease = (f: number, a: number, b: number, e = SMOOTH) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: e });
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Cam = { s: number; cx: number; cy: number };
function camera(f: number): Cam {
	const push = ease(f, 52, 78);
	const s1 = lerp(1, 1.7, push);
	const cx1 = lerp(960, ASK_CENTER.x, push);
	const cy1 = lerp(540, ASK_CENTER.y, push);
	const fold = ease(f, 104, 122, Easing.bezier(0.6, 0, 0.15, 1));
	return { s: Math.exp(lerp(Math.log(s1), Math.log(TILE_SCALE), fold)), cx: lerp(cx1, 960, fold), cy: lerp(cy1, 540, fold) };
}
const toScreen = (p: { x: number; y: number }, cam: Cam) => ({ x: 960 + (p.x - cam.cx) * cam.s, y: 540 + (p.y - cam.cy) * cam.s });

export function Draft() {
	const f = useCurrentFrame();
	const { fps } = useVideoConfig();
	const cam = camera(f);
	const lockup = spring({ frame: f - 128, fps, config: { damping: 200, stiffness: 70 } });
	const shiftX = -302 * lockup;

	return (
		<AbsoluteFill style={{ background: C.canvas, overflow: 'hidden' }}>
			<Glow f={f} />
			<Headline f={f} />
			<AbsoluteFill style={{ transform: `translateX(${shiftX}px)` }}>
				<AbsoluteFill style={{ transformOrigin: '0 0', transform: `translate(${960 - cam.cx * cam.s}px, ${540 - cam.cy * cam.s}px) scale(${cam.s})` }}>
					<Window f={f} />
				</AbsoluteFill>
				<Tile f={f} />
			</AbsoluteFill>
			<Wordmark f={f} shiftX={shiftX} />
			<Cursor f={f} cam={cam} />
			<Sounds />
		</AbsoluteFill>
	);
}

function Glow({ f }: { f: number }) {
	const drift = Math.sin(f / 40) * 30;
	return (
		<AbsoluteFill
			style={{
				background: `radial-gradient(900px 600px at ${70 + drift / 10}% 0%, rgba(21,128,61,0.07), transparent 70%), radial-gradient(700px 500px at ${10 - drift / 12}% 100%, rgba(214,180,120,0.10), transparent 70%)`,
			}}
		/>
	);
}

function Headline({ f }: { f: number }) {
	const lines = [['Your', 'own', 'server,'], ['in', 'your', 'pocket.']];
	const leave = ease(f, 30, 41);
	if (leave >= 1) return null;
	let i = 0;
	return (
		<AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', transform: `translateY(${-80 * leave}px)`, opacity: 1 - leave }}>
			<div style={{ fontFamily: SERIF, fontSize: 108, lineHeight: 1.08, color: C.ink, letterSpacing: '-0.02em', textAlign: 'center' }}>
				{lines.map((words, l) => (
					<div key={l}>
						{words.map((w) => {
							const t = ease(f, 3 + i * 2.5, 3 + i * 2.5 + 12, OUT);
							i += 1;
							const italic = w === 'pocket.';
							return (
								<span
									key={w + i}
									style={{
										display: 'inline-block',
										margin: '0 0.12em',
										opacity: t,
										transform: `translateY(${(1 - t) * 28}px)`,
										filter: `blur(${(1 - t) * 10}px)`,
										fontStyle: italic ? 'italic' : 'normal',
										color: italic ? C.accent : C.ink,
									}}>
									{w}
								</span>
							);
						})}
					</div>
				))}
			</div>
		</AbsoluteFill>
	);
}

function Window({ f }: { f: number }) {
	const { fps } = useVideoConfig();
	const rise = spring({ frame: f - 33, fps, config: { damping: 24, stiffness: 120, mass: 1 } });
	const ink = ease(f, 106, 116);
	const morph = ease(f, 108, 122, Easing.bezier(0.5, 0, 0.2, 1));
	const gone = ease(f, 121, 124);
	const h = lerp(WIN_H, WIN_W, morph);
	const radius = lerp(18, WIN_W * (9 / 32), morph);
	const focus = ease(f, 54, 62) * (1 - ink);
	const typed = Math.max(0, Math.min(PROMPT.length, Math.floor((f - 60) / 1.05)));
	const hasText = typed > 0;
	const sendPress = f >= 102 && f < 106 ? 0.9 : 1;
	const caretOn = typed < PROMPT.length || Math.floor(f / 8) % 2 === 0;
	if (f < 33 || gone >= 1) return null;
	return (
		<div
			style={{
				position: 'absolute',
				left: WIN_X,
				top: 540 - h / 2 + (1 - rise) * 320,
				width: WIN_W,
				height: h,
				borderRadius: radius,
				overflow: 'hidden',
				background: '#fafafa',
				opacity: Math.min(1, rise * 1.6) * (1 - gone),
				transform: `scale(${0.94 + 0.06 * rise})`,
				boxShadow: `0 ${40 * (1 - ink)}px ${120 * (1 - ink)}px rgba(40,30,10,${0.18 * (1 - ink)}), 0 0 0 1px rgba(0,0,0,${0.06 * (1 - ink)})`,
			}}>
			<div style={{ height: BAR_H, background: C.chrome, display: 'flex', alignItems: 'center', padding: '0 16px', gap: 8, position: 'relative' }}>
				{['#ff5f57', '#febc2e', '#28c840'].map((c) => (
					<span key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c }} />
				))}
				<div
					style={{
						position: 'absolute',
						left: '50%',
						transform: 'translateX(-50%)',
						height: 26,
						padding: '0 16px',
						borderRadius: 13,
						background: 'rgba(255,255,255,0.75)',
						fontFamily: APP_FONT,
						fontSize: 13,
						color: '#55524b',
						display: 'flex',
						alignItems: 'center',
						gap: 6,
					}}>
					<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2.4'>
						<rect x='5' y='11' width='14' height='10' rx='2' />
						<path d='M8 11V8a4 4 0 0 1 8 0v3' />
					</svg>
					files.costop.in/home
				</div>
			</div>
			<div style={{ position: 'relative', width: WIN_W, height: 900 * K }}>
				<Img src={staticFile('ui/home.png')} style={{ width: WIN_W, height: 900 * K, display: 'block' }} />
				{/* focus ring on the Ask bar */}
				<div
					style={{
						position: 'absolute',
						left: ASK.x * K - 1,
						top: ASK.y * K - 1,
						width: ASK.w * K + 2,
						height: ASK.h * K + 2,
						borderRadius: ASK.r * K + 1,
						border: `${1.5 * K}px solid ${C.accent}`,
						boxShadow: `0 0 0 ${4 * K}px rgba(21,128,61,0.16)`,
						opacity: focus,
					}}
				/>
				{/* typed prompt + caret */}
				<div
					style={{
						position: 'absolute',
						left: INPUT_X * K,
						top: ASK.y * K,
						height: ASK.h * K,
						display: 'flex',
						alignItems: 'center',
						fontFamily: APP_FONT,
						fontSize: 16 * K,
						color: C.ink,
						whiteSpace: 'pre',
					}}>
					{PROMPT.slice(0, typed)}
					{f >= 55 && f < 106 && caretOn ? <span style={{ width: 1.6 * K, height: 20 * K, background: C.accent, marginLeft: 1 }} /> : null}
				</div>
				{/* Send turns green once there is text, presses on click */}
				<div
					style={{
						position: 'absolute',
						left: SEND.x * K,
						top: SEND.y * K,
						width: SEND.s * K,
						height: SEND.s * K,
						borderRadius: SEND.r * K,
						background: C.accent,
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center',
						opacity: hasText ? 1 : 0,
						transform: `scale(${sendPress})`,
						boxShadow: f >= 102 ? `0 0 0 ${8 * K * ease(f, 102, 112)}px rgba(21,128,61,${0.25 * (1 - ease(f, 102, 112))})` : 'none',
					}}>
					<svg width={18 * K} height={18 * K} viewBox='0 0 24 24' fill='none' stroke={C.accentInk} strokeWidth='2.4' strokeLinecap='round' strokeLinejoin='round'>
						<path d='M12 19V5M5 12l7-7 7 7' />
					</svg>
				</div>
			</div>
			{/* the window fills with ink as it folds into the logo tile */}
			<div style={{ position: 'absolute', inset: 0, background: C.ink, opacity: ink }} />
		</div>
	);
}

function Tile({ f }: { f: number }) {
	const { fps } = useVideoConfig();
	const show = ease(f, 120, 123);
	if (show <= 0) return null;
	const draw = ease(f, 124, 140, OUT);
	const node = (start: number) => spring({ frame: f - start, fps, config: { damping: 11, stiffness: 180, mass: 0.6 } });
	const ripple = ease(f, 134, 162, OUT);
	return (
		<div style={{ position: 'absolute', left: 960 - TILE / 2, top: 540 - TILE / 2, width: TILE, height: TILE, opacity: show }}>
			<svg width={TILE} height={TILE} viewBox='0 0 32 32' style={{ overflow: 'visible' }}>
				<rect width='32' height='32' rx='9' fill={C.ink} />
				<path
					d='M10.5 10.5l5.5 6.2 5.5-6.2M16 16.7V22.5'
					pathLength={1}
					strokeDasharray='1'
					strokeDashoffset={1 - draw}
					fill='none'
					stroke={C.canvas}
					strokeWidth='2.4'
					strokeLinecap='round'
					strokeLinejoin='round'
				/>
				<circle cx='10.5' cy='10.5' r={2.2 * node(127)} fill={C.canvas} />
				<circle cx='21.5' cy='10.5' r={2.2 * node(130)} fill={C.canvas} />
				<circle cx='16' cy='22.5' r={4 + 10 * ripple} fill='none' stroke={C.accent} strokeWidth={0.6} opacity={f >= 134 ? 0.7 * (1 - ripple) : 0} />
				<circle cx='16' cy='22.5' r={2.4 * node(134)} fill='#22c55e' />
			</svg>
		</div>
	);
}

function Wordmark({ f, shiftX }: { f: number; shiftX: number }) {
	const t = ease(f, 132, 148, OUT);
	const url = ease(f, 142, 156, OUT);
	if (t <= 0) return null;
	const tileRight = 960 + shiftX + TILE / 2;
	return (
		<>
			<div
				style={{
					position: 'absolute',
					left: tileRight + 44,
					top: 540,
					transform: `translateY(-54%) translateX(${(1 - t) * -24}px)`,
					fontFamily: SERIF,
					fontSize: 150,
					letterSpacing: '-0.025em',
					color: C.ink,
					opacity: t,
					filter: `blur(${(1 - t) * 12}px)`,
					clipPath: `inset(-20% ${(1 - t) * 100}% -20% 0)`,
					lineHeight: 1,
				}}>
				YouNode
			</div>
			<div
				style={{
					position: 'absolute',
					left: 0,
					right: 0,
					top: 540 + TILE / 2 + 70,
					textAlign: 'center',
					fontFamily: MONO,
					fontSize: 30,
					color: C.muted,
					opacity: url,
					transform: `translateY(${(1 - url) * 14}px)`,
					letterSpacing: '0.02em',
				}}>
				files.costop.in
			</div>
		</>
	);
}

/* Claude-style multiplayer cursor: arrow + name tag; stays pinned to the UI while the camera moves. */
function Cursor({ f, cam }: { f: number; cam: Cam }) {
	if (f < 10 || f > 112) return null;
	const enter = ease(f, 10, 30, OUT);
	const idle = { x: 1260 + Math.sin(f / 9) * 6, y: 700 + Math.cos(f / 11) * 5 };
	const start = { x: lerp(2000, idle.x, enter), y: lerp(1140, idle.y, enter) };
	const toClick = ease(f, 38, 52);
	const click = toScreen(CLICK_POINT, cam);
	let p = { x: lerp(start.x, click.x, toClick), y: lerp(start.y, click.y, toClick) };
	const rest = toScreen(REST_POINT, cam);
	const aside = ease(f, 60, 72);
	p = { x: lerp(p.x, rest.x, aside), y: lerp(p.y, rest.y, aside) };
	const send = toScreen(SEND_CENTER, cam);
	const toSend = ease(f, 90, 100);
	p = { x: lerp(p.x, send.x, toSend), y: lerp(p.y, send.y, toSend) };
	const press = (f >= 53 && f < 57) || (f >= 101 && f < 105) ? 0.86 : 1;
	const fade = 1 - ease(f, 104, 110);
	const ring = (t0: number) => {
		const r = ease(f, t0, t0 + 16, OUT);
		return f >= t0 && r < 1 ? (
			<div
				style={{
					position: 'absolute',
					left: -40 * r,
					top: -40 * r,
					width: 80 * r,
					height: 80 * r,
					borderRadius: '50%',
					border: `2px solid ${C.accent}`,
					opacity: 0.6 * (1 - r),
				}}
			/>
		) : null;
	};
	return (
		<div style={{ position: 'absolute', left: p.x, top: p.y, opacity: Math.min(enter * 2, 1) * fade }}>
			{ring(54)}
			{ring(102)}
			<div style={{ transform: `scale(${press})`, transformOrigin: '0 0' }}>
				<svg width='34' height='34' viewBox='0 0 24 24' style={{ filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.25))' }}>
					<path d='M4 2.5 19.5 12l-6.8 1.6L9.3 20z' fill={C.ink} stroke='#fff' strokeWidth='1.6' strokeLinejoin='round' />
				</svg>
				<div
					style={{
						position: 'absolute',
						left: 24,
						top: 28,
						padding: '6px 14px',
						borderRadius: 999,
						background: C.accent,
						color: '#fff',
						fontFamily: APP_FONT,
						fontSize: 18,
						fontWeight: 600,
						boxShadow: '0 4px 14px rgba(21,128,61,0.3)',
					}}>
					You
				</div>
			</div>
		</div>
	);
}

const SFX: [string, number, number][] = [
	['whoosh', 33, 0.22],
	['tick', 54, 0.55],
	['typing', 60, 0.45],
	['tick', 102, 0.55],
	['pop', 103, 0.22],
	['whoosh', 105, 0.35],
	['chime', 112, 0.42],
	['pop', 134, 0.18],
];

function Sounds() {
	const { durationInFrames } = useVideoConfig();
	return (
		<>
			<Audio src={staticFile('music.wav')} volume={(fr) => 0.62 * interpolate(fr, [durationInFrames - 12, durationInFrames], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
			{SFX.map(([name, at, vol], i) => (
				<Sequence key={i} from={at} layout='none'>
					<Audio src={staticFile(`sfx/${name}.mp3`)} volume={vol} />
				</Sequence>
			))}
		</>
	);
}
