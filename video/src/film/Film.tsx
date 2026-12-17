import type React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useVideoConfig } from 'remotion';
import { EndScene, HostScene, INSTALL_ENTERS, INSTALL_KEYS, InstallScene, PrivacyScene, WallScene } from './scenes2';
import { AgentLive, CLIP_RECV, ClipLive, KbLive, LIVE_EVENTS, SplitLive } from './scenes3';
import { APP_FONT, MONO, SERIF } from '../brand';
import VO from '../../scripts/vo_lines.json';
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
	Vignette,
	WIN,
	WIN_H,
	WIN_X,
	WIN_Y,
	WK,
	camAt,
	useF,
	ease,
	lerp,
	pathAt,
	toScreen,
	ui,
	world,
	zoom,
} from './kit';

/* YouNode launch film, 82 s, rendered at 60 fps (scene timings are in 30 fps units, see useF). Scene times sit on the
   120 BPM grid of public/music.wav (scripts/compose_score.py) and the voice lines in scripts/vo_lines.json. */
export const FILM_SECONDS = 82;
const S = (sec: number) => Math.round(sec * 30);
const SCENES = {
	phone: [0, S(5)],
	intro: [S(5), S(8.5)],
	install: [S(8.5), S(19)],
	files: [S(19), S(25.5)],
	clip: [S(25.5), S(30.5)],
	agent: [S(30.5), S(39)],
	kb: [S(39), S(44.5)],
	split: [S(44.5), S(53.5)],
	host: [S(53.5), S(58)],
	heal: [S(58), S(62)],
	privacy: [S(62), S(69.5)],
	wall: [S(69.5), S(74.5)],
	end: [S(74.5), S(82)],
} as const;

export function Film() {
	const { fps } = useVideoConfig();
	const k = fps / 30;
	return (
		<AbsoluteFill style={{ background: D.bg, overflow: 'hidden' }}>
			{(Object.keys(SCENES) as (keyof typeof SCENES)[]).map((key) => {
				const [a, b] = SCENES[key];
				const Scene = SCENE_COMPONENTS[key];
				return (
					<Sequence key={key} from={Math.round(a * k)} durationInFrames={Math.round((b - a) * k)} name={key}>
						<Scene />
					</Sequence>
				);
			})}
			<Vignette />
			<Sounds />
		</AbsoluteFill>
	);
}

/* 1 · 0–5 s: an old phone wakes up and becomes a server */
function PhoneScene() {
	const f = useF();
	const fps = 30;
	const rise = spring({ frame: f - 4, fps, config: { damping: 30, stiffness: 60 } });
	const wake = ease(f, 14, 30);
	const cmd = 'bash run_myforever.sh';
	const typed = Math.max(0, Math.min(cmd.length, Math.floor((f - 44) / 1.4)));
	const entered = f >= 90;
	const out1 = ease(f, 92, 98);
	const out2 = ease(f, 100, 108);
	const glow = ease(f, 100, 130, OUT);
	const exit = ease(f, 138, 150, SNAP);
	return (
		<AbsoluteFill>
			<Backdrop f={f} hue='none' />
			<AbsoluteFill style={{ background: `radial-gradient(520px 520px at 1340px 560px, rgba(34,197,94,${0.05 + 0.18 * glow}), transparent 70%)` }} />
			<div style={{ position: 'absolute', left: 150, top: 380, width: 900, opacity: 1 - exit }}>
				<SerifLine f={f} text='That old phone in your drawer…' start={16} size={78} align='left' leaveAt={86} accent={[]} />
			</div>
			<div style={{ position: 'absolute', left: 150, top: 380, width: 900, opacity: 1 - exit }}>
				<SerifLine f={f} text='…is your new server.' start={92} size={110} align='left' accent={['server.']} />
			</div>
			<div
				style={{
					position: 'absolute',
					left: 1340 - 190,
					top: lerp(1200, 160, rise),
					width: 380,
					height: 780,
					borderRadius: 60,
					padding: 11,
					background: '#050506',
					boxShadow: `0 0 0 1.5px rgba(255,255,255,0.12), 0 60px 160px rgba(0,0,0,0.8), 0 0 ${120 * glow}px rgba(34,197,94,${0.35 * glow})`,
					transform: `rotate(${lerp(-6, -2, rise)}deg) scale(${1 - 0.3 * exit}) translateY(${-200 * exit}px)`,
					opacity: 1 - exit,
				}}>
				<div style={{ width: '100%', height: '100%', borderRadius: 50, overflow: 'hidden', background: '#000', position: 'relative' }}>
					<div style={{ position: 'absolute', inset: 0, background: '#0c0f0d', opacity: wake }} />
					<div style={{ position: 'absolute', top: 70, left: 26, right: 20, fontFamily: MONO, fontSize: 19, lineHeight: 1.6, color: '#d4d4d8', opacity: wake }}>
						<div style={{ color: '#71717a' }}>Welcome to Termux</div>
						<div style={{ marginTop: 18 }}>
							<span style={{ color: D.accent }}>~ $</span> {cmd.slice(0, typed)}
							{!entered && Math.floor(f / 8) % 2 === 0 ? <span style={{ background: D.accent, marginLeft: 2 }}>&nbsp;</span> : null}
						</div>
						<div style={{ opacity: out1, color: '#a1a1aa' }}>Starting YouNode…</div>
						<div style={{ opacity: out2, color: D.accent }}>✓ Serving on :8000</div>
					</div>
					<div style={{ position: 'absolute', top: 12, left: '50%', marginLeft: -54, width: 108, height: 30, borderRadius: 16, background: '#000' }} />
				</div>
			</div>
		</AbsoluteFill>
	);
}

/* 2 · 5–8.5 s: "Introducing YouNode" with real screens orbiting it */
const RING = [
	'home-dark',
	'files-photos-dark',
	'agentic-dark',
	'clipboard-light',
	'hosting-dark',
	'dev-dark',
	'split-files-agentic-dark',
	'health-light',
	'preview-photo-dark',
	'logs-dark',
	'deployed-light',
	'split-home-terminal-dark',
	'files-photos-light',
	'agentic-light',
];
function IntroScene() {
	const f = useF();
	const fly = ease(f, 0, 26, OUT);
	const scatter = ease(f, 88, 105, Easing2);
	const pill = ease(f, 4, 16, OUT);
	const nameT = f >= 30 ? 1 : 0; // the name lands on 6.0 s, right after the music stop
	const nameIn = ease(f, 30, 44, OUT);
	const cards = RING.map((name, i) => {
		const a = (i / RING.length) * Math.PI * 2 + f * 0.006 + 0.4;
		const depth = (Math.sin(a) + 1) / 2; // 0 back → 1 front
		const rx = lerp(1700, 820, fly) * (1 + 1.6 * scatter);
		const ry = lerp(600, 200, fly) * (1 + 1.6 * scatter);
		return { name, x: 960 + Math.cos(a) * rx, y: 560 + Math.sin(a) * ry, depth, i };
	});
	const back = cards.filter((c) => c.depth < 0.5);
	const front = cards.filter((c) => c.depth >= 0.5);
	const card = (c: (typeof cards)[number]) => {
		const s = lerp(0.55, 1.05, c.depth) * lerp(1.8, 1, fly);
		return (
			<div
				key={c.name}
				style={{
					position: 'absolute',
					left: c.x - 180,
					top: c.y - 112,
					width: 360,
					height: 225,
					borderRadius: 14,
					overflow: 'hidden',
					transform: `scale(${s}) rotateY(${Math.cos(c.depth * Math.PI) * 18}deg)`,
					opacity: lerp(0.35, 1, c.depth) * fly * (1 - scatter),
					filter: `blur(${(1 - fly) * 14 + (1 - c.depth) * 2.5}px) brightness(${lerp(0.55, 1, c.depth)})`,
					boxShadow: '0 30px 80px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.1)',
				}}>
				<Img src={ui(c.name)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top left' }} />
			</div>
		);
	};
	return (
		<AbsoluteFill style={{ perspective: 1600 }}>
			<Backdrop f={f} />
			{back.map(card)}
			<AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 30, opacity: 1 - scatter }}>
				<Pill opacity={pill} style={{ transform: `translateY(${(1 - pill) * 12}px)` }}>
					Open source · Self-hosted
				</Pill>
				<div style={{ fontFamily: SERIF, fontSize: 150, color: D.ink, letterSpacing: '-0.03em', lineHeight: 1, textShadow: '0 10px 60px rgba(0,0,0,0.8)' }}>
					<span style={{ opacity: pill, filter: `blur(${(1 - pill) * 8}px)` }}>Introducing </span>
					<span style={{ display: 'inline-block', opacity: nameT * nameIn, filter: `blur(${(1 - nameIn) * 14}px)`, transform: `scale(${lerp(1.08, 1, nameIn)})`, fontStyle: 'italic', color: D.accent }}>YouNode</span>
				</div>
			</AbsoluteFill>
			{front.map(card)}
		</AbsoluteFill>
	);
}
const Easing2 = SNAP;

/* 4 · 14.5–21 s: Files in a browser, photos, and a dark → light → dark flip from the theme toggle */
const ROW_PHOTOS = world(229, 621);
const TOGGLE = world(1252, 30);
const PHOTO_GRID = world(1040, 270);
function FilesScene() {
	const f = useF();
	const fps = 30;
	const rise = spring({ frame: f, fps, config: { damping: 24, stiffness: 120 } });
	const inPhotos = f >= 50;
	const cam = camAt(f, [
		[0, REST],
		[50, REST],
		[54, { s: 1.04, cx: 960, cy: 540 }],
		[90, { s: 1.45, cx: PHOTO_GRID.x, cy: PHOTO_GRID.y + 80 }],
		[104, { s: 1.45, cx: PHOTO_GRID.x, cy: PHOTO_GRID.y + 80 }],
		[122, { s: 1.12, cx: 1100, cy: 470 }],
		[195, { s: 1.08, cx: 1080, cy: 480 }],
	]);
	const flipOn = ease(f, 128, 146, OUT);
	const flipOff = ease(f, 172, 188, OUT);
	const tog = toScreen(TOGGLE, cam);
	const big = 2300;
	const base = inPhotos ? 'files-photos' : 'files';
	const lightClip = `circle(${big * flipOn * (1 - 0)}px at ${TOGGLE.x - WIN_X}px ${TOGGLE.y - WIN_Y - WIN.bar}px)`;
	const darkBack = `circle(${big * flipOff}px at ${TOGGLE.x - WIN_X}px ${TOGGLE.y - WIN_Y - WIN.bar}px)`;
	const laptop = pathAt(f, [
		[0, { x: 1900, y: 1000 }],
		[24, { x: 820, y: 760 }],
		[44, toScreen(ROW_PHOTOS, cam)],
		[70, { x: 1300, y: 860 }],
		[195, { x: 1360, y: 900 }],
	]);
	const phone = pathAt(f, [
		[0, { x: -100, y: 900 }],
		[60, { x: 420, y: 700 }],
		[120, { x: 520, y: 640 }],
		[195, { x: 480, y: 700 }],
	]);
	const you = pathAt(f, [
		[100, { x: 1500, y: 300 }],
		[124, tog],
		[160, { x: tog.x - 60, y: tog.y + 140 }],
		[170, tog],
		[195, { x: tog.x - 80, y: tog.y + 200 }],
	]);
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<Camera cam={cam}>
				<div style={{ position: 'absolute', inset: 0, transform: `translateY(${(1 - rise) * 260}px)`, opacity: Math.min(1, rise * 1.6) }}>
					<BrowserWindow src={ui(`${base}-dark`)} url={inPhotos ? 'files.costop.in/admin?path=Photos/Favourites' : 'files.costop.in/admin'}>
						{f >= 128 ? (
							<div style={{ position: 'absolute', inset: 0, clipPath: lightClip }}>
								<img src={ui(`${base}-light`)} style={{ width: '100%', height: '100%', display: 'block' }} />
								{f >= 172 ? (
									<div style={{ position: 'absolute', inset: 0, clipPath: darkBack }}>
										<img src={ui(`${base}-dark`)} style={{ width: '100%', height: '100%', display: 'block' }} />
									</div>
								) : null}
							</div>
						) : null}
						{f >= 44 && f < 54 ? <div style={{ position: 'absolute', left: 146 * WK, top: 597 * WK, width: 1199 * WK, height: 48 * WK, background: 'rgba(34,197,94,0.12)', borderRadius: 8 }} /> : null}
					</BrowserWindow>
				</div>
			</Camera>
			<Cursor f={f} p={laptop} name='Laptop' color={D.blue} clicks={[44]} opacity={ease(f, 4, 14) * (1 - ease(f, 150, 160))} />
			<Cursor f={f} p={phone} name='Phone' color={D.orange} clicks={[]} opacity={ease(f, 40, 52) * (1 - ease(f, 150, 160))} />
			<Cursor f={f} p={you} name='You' color={D.accentDeep} clicks={[124, 170]} opacity={ease(f, 98, 106)} />
		</AbsoluteFill>
	);
}

/* 6 · 26–34 s: ask, the agent reads your files, answers with sources; @clip adds clipboard context */
const ASK = { x: 146, y: 229.9, w: 720, h: 58 };
const SEND = { x: 816, y: 237.9, s: 42 };
const PROMPT = 'Summarize my notes from today';
function AgentScene() {
	const f = useF();
	const fps = 30;
	const askC = world(ASK.x + ASK.w / 2, ASK.y + ASK.h / 2);
	const sendC = world(SEND.x + SEND.s / 2, SEND.y + SEND.s / 2);
	const phase = f < 84 ? 'home' : f < 160 ? 'chat' : 'mention';
	const cam =
		phase === 'home'
			? camAt(f, [
					[0, REST],
					[14, REST],
					[34, { s: 1.65, cx: askC.x, cy: askC.y }],
				])
			: phase === 'chat'
				? camAt(f, [
						[84, { s: 1.0, cx: 960, cy: 540 }],
						[150, { s: 1.3, cx: world(890, 380).x, cy: world(890, 380).y }],
					])
				: camAt(f, [
						[160, { s: 1.0, cx: 960, cy: 540 }],
						[200, { s: 1.6, cx: world(890, 420).x, cy: world(890, 420).y }],
					]);
	const typed = Math.max(0, Math.min(PROMPT.length, Math.floor((f - 30) / 1.2)));
	const reading = ease(f, 86, 92) * (1 - ease(f, 108, 114));
	const stream = ease(f, 112, 150, (x) => x);
	const mentionTyped = Math.max(0, Math.min(5, Math.floor((f - 168) / 3)));
	const you = pathAt(f, [
		[0, { x: 1500, y: 900 }],
		[18, toScreen(world(330, ASK.y + ASK.h / 2), cam)],
		[40, { x: 1300, y: 760 }],
		[70, toScreen(sendC, cam)],
		[84, toScreen(sendC, cam)],
	]);
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<Camera cam={cam}>
				{phase === 'home' ? (
					<BrowserWindow src={ui('home-dark')} url='files.costop.in/home'>
						<div style={{ position: 'absolute', left: ASK.x * WK, top: ASK.y * WK, width: ASK.w * WK, height: ASK.h * WK, borderRadius: 20 * WK, border: `${1.5 * WK}px solid ${D.accent}`, boxShadow: `0 0 0 ${4 * WK}px rgba(34,197,94,0.18)`, opacity: ease(f, 18, 24) }} />
						<div style={{ position: 'absolute', left: 176 * WK, top: ASK.y * WK, width: 600 * WK, height: ASK.h * WK, background: '#101012', opacity: f >= 18 ? 1 : 0 }} />
						<div style={{ position: 'absolute', left: 192 * WK, top: ASK.y * WK, height: ASK.h * WK, display: 'flex', alignItems: 'center', fontFamily: APP_FONT, fontSize: 16 * WK, color: '#fafafa', whiteSpace: 'pre' }}>
							{f >= 18 ? PROMPT.slice(0, typed) : ''}
							{f >= 18 && Math.floor(f / 8) % 2 === 0 ? <span style={{ width: 1.6 * WK, height: 20 * WK, background: D.accent, marginLeft: 1 }} /> : null}
						</div>
						<div
							style={{
								position: 'absolute',
								left: SEND.x * WK,
								top: SEND.y * WK,
								width: SEND.s * WK,
								height: SEND.s * WK,
								borderRadius: 14 * WK,
								background: D.accentDeep,
								opacity: typed > 0 ? 1 : 0,
								transform: `scale(${f >= 72 && f < 76 ? 0.9 : 1})`,
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
							}}>
							<svg width={18 * WK} height={18 * WK} viewBox='0 0 24 24' fill='none' stroke='#fff' strokeWidth='2.4' strokeLinecap='round' strokeLinejoin='round'>
								<path d='M12 19V5M5 12l7-7 7 7' />
							</svg>
						</div>
					</BrowserWindow>
				) : phase === 'chat' ? (
					<BrowserWindow src={ui('agentic-dark')} url='files.costop.in/agentic'>
						{/* the answer streams in: a page-coloured curtain lifts off it */}
						<div style={{ position: 'absolute', left: 500 * WK, top: (228 + 305 * stream) * WK, width: 790 * WK, height: (305 - 305 * stream) * WK, background: '#0a0a0a' }} />
						<div style={{ position: 'absolute', left: 514 * WK, top: 236 * WK, opacity: reading, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 18px', borderRadius: 999, background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.4)', fontFamily: APP_FONT, fontSize: 18, color: '#86efac' }}>
							<ThinkingMark f={f} /> Reading 3 files…
						</div>
					</BrowserWindow>
				) : (
					<BrowserWindow src={ui('agentic-mention-dark')} url='files.costop.in/agentic'>
						<div style={{ position: 'absolute', left: 1040 * WK - 200, top: 630 * WK - 30, opacity: 0 }} />
						{mentionTyped < 5 ? <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0)' }} /> : null}
					</BrowserWindow>
				)}
			</Camera>
			{phase === 'home' ? <Cursor f={f} p={you} name='You' color={D.accentDeep} clicks={[18, 72]} opacity={ease(f, 2, 10)} /> : null}
			<Disclaimer opacity={ease(f, 84, 96)} />
		</AbsoluteFill>
	);
}
function ThinkingMark({ f }: { f: number }) {
	const p = (k: number) => 0.6 + 0.4 * Math.sin(f / 3 + k);
	return (
		<svg width='26' height='26' viewBox='0 0 32 32'>
			<path d='M10.5 10.5l5.5 6.2 5.5-6.2M16 16.7V22.5' fill='none' stroke='#86efac' strokeWidth='2.4' strokeLinecap='round' strokeLinejoin='round' opacity={0.7} />
			<circle cx='10.5' cy='10.5' r={2.4 * p(0)} fill='#86efac' />
			<circle cx='21.5' cy='10.5' r={2.4 * p(2)} fill='#86efac' />
			<circle cx='16' cy='22.5' r={2.6 * p(4)} fill={D.accent} />
		</svg>
	);
}

/* 9 · 46.5–50.5 s: a crash at night; the supervisor brings it back */
function HealScene() {
	const f = useF();
	const fps = 30;
	const errRow = world(745, 828);
	const cam = camAt(f, [
		[0, { s: 1.0, cx: 960, cy: 540 }],
		[36, { s: 1.75, cx: errRow.x, cy: errRow.y - 40 }],
	]);
	const red = ease(f, 18, 30) * (1 - ease(f, 66, 76));
	const ok = spring({ frame: f - 66, fps, config: { damping: 12, stiffness: 180, mass: 0.6 } });
	return (
		<AbsoluteFill>
			<Backdrop f={f} />
			<Camera cam={cam}>
				<BrowserWindow src={ui('logs-dark')} url='files.costop.in/admin?section=logs'>
					<div style={{ position: 'absolute', left: 148 * WK, top: 808 * WK, width: 1197 * WK, height: 42 * WK, background: `rgba(239,68,68,${0.25 * red})`, boxShadow: `0 0 ${30 * red}px rgba(239,68,68,${0.5 * red})`, borderRadius: 4 }} />
				</BrowserWindow>
			</Camera>
			{f >= 62 ? (
				<div style={{ position: 'absolute', left: 0, right: 0, top: 170, display: 'flex', justifyContent: 'center' }}>
					<div
						style={{
							display: 'flex',
							alignItems: 'center',
							gap: 16,
							padding: '18px 30px',
							borderRadius: 999,
							background: '#0f1a13',
							border: '1px solid rgba(34,197,94,0.6)',
							boxShadow: '0 20px 70px rgba(0,0,0,0.7), 0 0 40px rgba(34,197,94,0.25)',
							fontFamily: APP_FONT,
							fontSize: 32,
							fontWeight: 600,
							color: '#dcfce7',
							transform: `scale(${Math.min(1.05, ok)})`,
							opacity: Math.min(1, ok),
						}}>
						<span style={{ width: 18, height: 18, borderRadius: 9, background: D.accent, boxShadow: '0 0 16px #22c55e' }} />
						Backend restarted · healthy again in 2.8 s
					</div>
				</div>
			) : null}
		</AbsoluteFill>
	);
}

const SCENE_COMPONENTS: Record<keyof typeof SCENES, () => React.JSX.Element> = {
	phone: PhoneScene,
	intro: IntroScene,
	install: InstallScene,
	files: FilesScene,
	clip: ClipLive,
	agent: AgentLive,
	kb: KbLive,
	split: SplitLive,
	host: HostScene,
	heal: HealScene,
	privacy: PrivacyScene,
	wall: WallScene,
	end: EndScene,
};

/* ---------- sound ---------- */
// speech spans (s): each line's start + its measured speech length, used to duck the music under the voice
const SPEECH_LEN: Record<string, number> = { l01: 3.55, l02: 1.08, l03c: 9.24, l04: 4.01, l05: 2.96, l06: 5.91, l06k: 4.7, l07: 6.07, l08: 2.95, l09: 3.03, l11p: 6.56, l10p: 4.18, l12e: 4.78 };
// The end line stops after "YouNode. Get it on GitHub," (owner: the handle is not spoken). "GitHub," ends 1.92 s into
// the line and "at rajput shashank…" starts at 2.28 s: the voice is muted in that pause.
const VO_CUT = { id: 'l12e', after: 2.1 };
const VO_MUTE_AT = ((VO as { id: string; at: number }[]).find((l) => l.id === VO_CUT.id)?.at ?? 75.2) + VO_CUT.after;
const SPANS = (VO as { id: string; at: number }[]).map((l) => [l.at, l.at + (l.id === VO_CUT.id ? 1.95 : (SPEECH_LEN[l.id] ?? 3))] as const);
/** 0 → 1 as the voice comes in (0.2 s ramps), so the music dips smoothly under every line. */
const duck = (sec: number) =>
	Math.max(0, ...SPANS.map(([a, b]) => Math.min(1, Math.max(0, (sec - (a - 0.25)) / 0.2), Math.max(0, (b + 0.35 - sec) / 0.2))));

// [effect in public/sfx2, second, volume] — every cut, click, landing and reveal has its sound
// [effect in public/sfx2, second, volume]: cuts, landings and reveals. Keystrokes, Enter, clicks and sends are not
// listed here: they come from the same clock or recording as the picture (KEYS below), so they always match it.
const SFX: [string, number, number][] = [
	['swoosh', 0.15, 0.18], ['tap', 3.0, 0.5], ['sparkle', 3.1, 0.22], ['swoosh', 5.0, 0.3], ['sparkle', 6.0, 0.32], ['hit', 6.0, 0.3],
	['whoosh', 8.5, 0.28], ['pop', 14.87, 0.3], ['pop', 16.22, 0.3], ['pop', 17.24, 0.3], ['whoosh', 19.0, 0.28], ['tap', 20.47, 0.45],
	['whoosh', 20.55, 0.18], ['tap', 23.13, 0.45], ['sparkle', 23.2, 0.22], ['tap', 24.67, 0.45], ['whoosh_down', 24.7, 0.18], ['whoosh', 53.5, 0.28],
	['tap', 54.77, 0.45], ['pop', 55.1, 0.2], ['pop', 55.5, 0.2], ['chime', 55.9, 0.28], ['swoosh', 56.7, 0.3], ['pop', 57.17, 0.2],
	['pop', 57.3, 0.2], ['pop', 57.43, 0.2], ['whoosh_down', 58.0, 0.25], ['glitch', 58.6, 0.12], ['hit', 58.62, 0.28], ['notify', 60.2, 0.38],
	['sparkle', 62.1, 0.22], ['tap', 64.4, 0.45], ['hit', 64.42, 0.2], ['swoosh', 66.0, 0.28], ['pop', 66.67, 0.2], ['pop', 67.0, 0.2],
	['pop', 67.33, 0.2], ['pop', 67.67, 0.2], ['swoosh', 69.5, 0.3], ['tap', 69.88, 0.4], ['tap', 71.14, 0.4], ['tap', 72.4, 0.4],
	['hit', 73.54, 0.3], ['sparkle', 73.56, 0.25], ['pop', 74.6, 0.3], ['sparkle', 75.3, 0.3], ['tap', 76.86, 0.35],
	// install: Codex panel, the one-command card, the Codex steps, running
	['swoosh', 8.5 + 84 / 30, 0.2], ['swoosh', 8.5 + 154 / 30, 0.25], ['pop', 8.5 + 160 / 30, 0.15], ['pop', 8.5 + 168 / 30, 0.15], ['pop', 8.5 + 176 / 30, 0.15], ['chime', 8.5 + 188 / 30, 0.2],
	// live scenes: cuts, the phone arriving, the copied text landing, the mention switch, the phone sheet
	['whoosh', 25.5, 0.26], ['swoosh', 25.5 + 66 / 30, 0.25], ['notify', CLIP_RECV, 0.34], ['sparkle', 25.5 + 96 / 30, 0.16],
	['whoosh', 30.5, 0.26], ['swoosh', 30.5 + 147 / 30, 0.2],
	['whoosh', 39, 0.26],
	['whoosh', 44.5, 0.26], ['swoosh', 44.5 + 168 / 30, 0.3],
];

/* One sound per real keystroke (install typing from the shared clock, live scenes from their recordings), one click
   per real press, and a lift for each send. sfx3 sounds are peak-aligned (they start on their transient). */
type Cue = [string, number, number];
const KEYS: Cue[] = (() => {
	const out: Cue[] = [];
	const key = (t: number, i: number) => out.push([`sfx3/key_${(i * 3) % 5 + 1}`, t, 0.3 + ((i * 7) % 5) * 0.02]);
	INSTALL_KEYS.forEach(key);
	INSTALL_ENTERS.forEach((t) => out.push(['sfx3/thock', t, 0.34]));
	let i = 0;
	for (const ev of LIVE_EVENTS) {
		for (const k of ev.keys) {
			if (k.key === 'Enter') out.push(['sfx3/thock', k.t, 0.34]);
			else key(k.t, i++);
		}
		for (const t of ev.downs) out.push(['sfx3/click', t, 0.42]);
		for (const t of ev.sends) {
			out.push(['sfx3/send', t + 0.03, 0.14]);
			out.push(['sfx2/swoosh', t + 0.05, 0.12]);
			out.push(['sfx2/pop', t + 0.7, 0.16]); // the answer lands (send hold + the mocked 0.45 s think, played at 2x)
		}
	}
	return out;
})();


function Sounds() {
	const { fps } = useVideoConfig();
	const end = FILM_SECONDS * fps;
	return (
		<>
			<Audio src={staticFile('music-claude.wav')} volume={(fr) => lerp(0.58, 0.34, duck(fr / fps)) * interpolate(fr, [end - 40, end], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
			<Audio src={staticFile('voiceover-master.wav')} volume={(fr) => interpolate(fr / fps, [VO_MUTE_AT - 0.03, VO_MUTE_AT], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
			{[...SFX.map(([name, at, vol]): Cue => [`sfx2/${name}`, at, vol]), ...KEYS].map(([name, at, vol], i) => (
				<Sequence key={i} from={Math.round(at * fps)} layout='none'>
					<Audio src={staticFile(`${name}.wav`)} volume={vol} />
				</Sequence>
			))}
		</>
	);
}
