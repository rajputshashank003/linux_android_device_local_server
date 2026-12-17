import type React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { APP_FONT, MONO, SERIF } from '../brand';

/* Shared pieces for the launch film: easing, camera, browser window, phone, cursors, serif lines, chips. */

export const D = {
	bg: '#09090b',
	ink: '#fafafa',
	muted: '#a1a1aa',
	accent: '#22c55e',
	accentDeep: '#15803d',
	chrome: '#18181b',
	line: 'rgba(255,255,255,0.08)',
	blue: '#3b82f6',
	orange: '#f97316',
	red: '#ef4444',
};

export const SMOOTH = Easing.bezier(0.45, 0, 0.2, 1);
export const OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const SNAP = Easing.bezier(0.7, 0, 0.1, 1);
export const ease = (f: number, a: number, b: number, e = SMOOTH) =>
	interpolate(f, [a, b], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: e });
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Log-space zoom so push-ins feel even. */
export const zoom = (a: number, b: number, t: number) => Math.exp(lerp(Math.log(a), Math.log(b), t));

/** Scene time in 30 fps units at any render fps, so the film renders at 60 fps with the same timings. */
export const useF = () => {
	const frame = useCurrentFrame();
	const { fps } = useVideoConfig();
	return (frame * 30) / fps;
};
export const ui = (name: string) => staticFile(`ui2/${name}.png`);

/* ---------- camera ---------- */
export type Cam = { s: number; cx: number; cy: number };
export const REST: Cam = { s: 1, cx: 960, cy: 540 };
/** Keyframed camera: [frame, cam] pairs, eased between neighbours. */
export function camAt(f: number, keys: [number, Cam][], e = SMOOTH): Cam {
	if (f <= keys[0][0]) return keys[0][1];
	for (let i = 1; i < keys.length; i++) {
		const [f1, c1] = keys[i];
		const [f0, c0] = keys[i - 1];
		if (f <= f1) {
			const t = ease(f, f0, f1, e);
			return { s: zoom(c0.s, c1.s, t), cx: lerp(c0.cx, c1.cx, t), cy: lerp(c0.cy, c1.cy, t) };
		}
	}
	return keys[keys.length - 1][1];
}
export const toScreen = (p: { x: number; y: number }, c: Cam) => ({ x: 960 + (p.x - c.cx) * c.s, y: 540 + (p.y - c.cy) * c.s });
export function Camera({ cam, children }: { cam: Cam; children: React.ReactNode }) {
	return (
		<AbsoluteFill style={{ transformOrigin: '0 0', transform: `translate(${960 - cam.cx * cam.s}px, ${540 - cam.cy * cam.s}px) scale(${cam.s})` }}>
			{children}
		</AbsoluteFill>
	);
}

/* ---------- backdrop ---------- */
export function Backdrop({ f, hue = 'green' }: { f: number; hue?: 'green' | 'none' }) {
	const drift = Math.sin(f / 50) * 4;
	return (
		<AbsoluteFill
			style={{
				background:
					hue === 'green'
						? `radial-gradient(1100px 700px at ${72 + drift}% -10%, rgba(34,197,94,0.13), transparent 70%), radial-gradient(900px 600px at ${8 - drift}% 110%, rgba(59,130,246,0.08), transparent 70%), ${D.bg}`
						: D.bg,
			}}
		/>
	);
}
export function Vignette() {
	return <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)', pointerEvents: 'none' }} />;
}

/* ---------- browser window holding a 1440×900 capture ---------- */
export const WIN = { w: 1360, bar: 40 };
export const WK = WIN.w / 1440;
export const WIN_H = 900 * WK + WIN.bar;
export const WIN_X = (1920 - WIN.w) / 2;
export const WIN_Y = (1080 - WIN_H) / 2;
/** A capture's CSS px → world px for a centred, unscaled window. */
export const world = (x: number, y: number) => ({ x: WIN_X + x * WK, y: WIN_Y + WIN.bar + y * WK });

type WindowProps = {
	src: string;
	url: string;
	light?: boolean;
	x?: number;
	y?: number;
	scale?: number;
	opacity?: number;
	children?: React.ReactNode;
	style?: React.CSSProperties;
};
export function BrowserWindow({ src, url, light, x = WIN_X, y = WIN_Y, scale = 1, opacity = 1, children, style }: WindowProps) {
	return (
		<div
			style={{
				position: 'absolute',
				left: x,
				top: y,
				width: WIN.w,
				height: WIN_H,
				borderRadius: 18,
				overflow: 'hidden',
				background: light ? '#fafafa' : '#0b0b0e',
				opacity,
				transform: `scale(${scale})`,
				transformOrigin: 'center center',
				boxShadow: '0 50px 140px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.09)',
				...style,
			}}>
			<div style={{ height: WIN.bar, background: light ? '#ece8df' : D.chrome, display: 'flex', alignItems: 'center', padding: '0 16px', gap: 8, position: 'relative' }}>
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
						background: light ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.06)',
						fontFamily: APP_FONT,
						fontSize: 13,
						color: light ? '#55524b' : '#a1a1aa',
						display: 'flex',
						alignItems: 'center',
						gap: 6,
					}}>
					<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2.4'>
						<rect x='5' y='11' width='14' height='10' rx='2' />
						<path d='M8 11V8a4 4 0 0 1 8 0v3' />
					</svg>
					{url}
				</div>
			</div>
			<div style={{ position: 'relative', width: WIN.w, height: 900 * WK }}>
				{src ? <Img src={src} style={{ width: WIN.w, height: 900 * WK, display: 'block' }} /> : null}
				{children}
			</div>
		</div>
	);
}

/* ---------- phone holding a 390×844 capture ---------- */
export const PHONE = { w: 400, h: 866 };
export function Phone({ src, x, y, scale = 1, opacity = 1, children, rotate = 0 }: { src: string; x: number; y: number; scale?: number; opacity?: number; rotate?: number; children?: React.ReactNode }) {
	return (
		<div
			style={{
				position: 'absolute',
				left: x,
				top: y,
				width: PHONE.w + 24,
				height: PHONE.h + 24,
				padding: 12,
				borderRadius: 64,
				background: '#050506',
				boxShadow: '0 60px 140px rgba(0,0,0,0.65), 0 0 0 1.5px rgba(255,255,255,0.14), inset 0 0 0 2px #1f1f23',
				transform: `scale(${scale}) rotate(${rotate}deg)`,
				transformOrigin: 'center center',
				opacity,
			}}>
			<div style={{ position: 'relative', width: PHONE.w, height: PHONE.h, borderRadius: 52, overflow: 'hidden', background: '#000' }}>
				{src ? <Img src={src} style={{ width: PHONE.w, height: PHONE.h, display: 'block' }} /> : null}
				{children}
				<div style={{ position: 'absolute', top: 12, left: '50%', marginLeft: -58, width: 116, height: 32, borderRadius: 18, background: '#000' }} />
			</div>
		</div>
	);
}

/* ---------- multiplayer cursor ---------- */
export type Pt = { x: number; y: number };
/** Position along keyframes [frame, point]. */
export function pathAt(f: number, keys: [number, Pt][], e = SMOOTH): Pt {
	if (f <= keys[0][0]) return keys[0][1];
	for (let i = 1; i < keys.length; i++) {
		const [f1, p1] = keys[i];
		const [f0, p0] = keys[i - 1];
		if (f <= f1) {
			const t = ease(f, f0, f1, e);
			return { x: lerp(p0.x, p1.x, t), y: lerp(p0.y, p1.y, t) };
		}
	}
	return keys[keys.length - 1][1];
}
export function Cursor({ p, name, color, f, clicks = [], opacity = 1 }: { p: Pt; name: string; color: string; f: number; clicks?: number[]; opacity?: number }) {
	const pressed = clicks.some((c) => f >= c && f < c + 4);
	return (
		<div style={{ position: 'absolute', left: p.x, top: p.y, opacity }}>
			{clicks.map((c) => {
				const r = ease(f, c, c + 16, OUT);
				return f >= c && r < 1 ? (
					<div
						key={c}
						style={{ position: 'absolute', left: -40 * r, top: -40 * r, width: 80 * r, height: 80 * r, borderRadius: '50%', border: `2px solid ${color}`, opacity: 0.7 * (1 - r) }}
					/>
				) : null;
			})}
			<div style={{ transform: `scale(${pressed ? 0.86 : 1})`, transformOrigin: '0 0' }}>
				<svg width='34' height='34' viewBox='0 0 24 24' style={{ filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.45))' }}>
					<path d='M4 2.5 19.5 12l-6.8 1.6L9.3 20z' fill={color} stroke='#fff' strokeWidth='1.6' strokeLinejoin='round' />
				</svg>
				<div
					style={{
						position: 'absolute',
						left: 24,
						top: 28,
						padding: '6px 14px',
						borderRadius: 999,
						background: color,
						color: '#fff',
						fontFamily: APP_FONT,
						fontSize: 18,
						fontWeight: 600,
						whiteSpace: 'nowrap',
						boxShadow: `0 4px 14px ${color}55`,
					}}>
					{name}
				</div>
			</div>
		</div>
	);
}

/* ---------- serif line: words rise out of a blur ---------- */
export function SerifLine({
	f,
	text,
	start,
	size = 96,
	stagger = 2.5,
	leaveAt,
	accent = [],
	style,
	align = 'center',
}: {
	f: number;
	text: string;
	start: number;
	size?: number;
	stagger?: number;
	leaveAt?: number;
	accent?: string[];
	style?: React.CSSProperties;
	align?: 'center' | 'left';
}) {
	const words = text.split(' ');
	const leave = leaveAt === undefined ? 0 : ease(f, leaveAt, leaveAt + 10);
	if (leave >= 1 || f < start - 1) return null;
	return (
		<div
			style={{
				fontFamily: SERIF,
				fontSize: size,
				lineHeight: 1.08,
				color: D.ink,
				letterSpacing: '-0.02em',
				textAlign: align,
				opacity: 1 - leave,
				filter: `blur(${leave * 10}px)`,
				transform: `translateY(${-30 * leave}px)`,
				...style,
			}}>
			{words.map((w, i) => {
				const t = ease(f, start + Math.pow(i, 0.85) * stagger, start + Math.pow(i, 0.85) * stagger + 12, OUT);
				const hi = accent.includes(w);
				return (
					<span
						key={i}
						style={{
							display: 'inline-block',
							margin: '0 0.12em',
							opacity: t,
							transform: `translateY(${(1 - t) * 26}px)`,
							filter: `blur(${(1 - t) * 10}px)`,
							fontStyle: hi ? 'italic' : 'normal',
							color: hi ? D.accent : D.ink,
						}}>
						{w}
					</span>
				);
			})}
		</div>
	);
}

/* ---------- small UI chips ---------- */
export function Pill({ children, opacity = 1, style }: { children: React.ReactNode; opacity?: number; style?: React.CSSProperties }) {
	return (
		<div
			style={{
				display: 'inline-flex',
				alignItems: 'center',
				gap: 10,
				padding: '10px 20px',
				borderRadius: 999,
				border: '1px solid rgba(34,197,94,0.35)',
				background: 'rgba(34,197,94,0.10)',
				color: '#86efac',
				fontFamily: APP_FONT,
				fontSize: 22,
				fontWeight: 600,
				letterSpacing: '0.01em',
				opacity,
				...style,
			}}>
			{children}
		</div>
	);
}

export function Disclaimer({ opacity = 1 }: { opacity?: number }) {
	return (
		<div style={{ position: 'absolute', right: 44, bottom: 34, fontFamily: APP_FONT, fontSize: 16, color: 'rgba(250,250,250,0.45)', opacity, letterSpacing: '0.02em' }}>
			Simulated and shortened
		</div>
	);
}

export const mono = MONO;

/* ---------- one clock for typing, picture and sound ----------
   public/music-claude.wav runs at 172 BPM; with its 0.163 s lead-in the first downbeat is at 0.227 s and, because the
   splice skips whole bars, the grid holds to the end. Typed characters land on 32nd notes and each one plays its own
   key sound at the same instant (Film.tsx reads keyTimes), so typing can never drift from its sound. */
export const BEAT = 0.34885;
export const GRID0 = 0.227;
export const KEY_STEP = BEAT / 8;
/** `sec` moved to the nearest 1/div of a beat. */
export const snap = (sec: number, div = 8) => GRID0 + Math.round((sec - GRID0) / (BEAT / div)) * (BEAT / div);
/** Characters shown at scene frame `f` (30 fps units) when typing of `n` characters starts near scene frame `at`. */
export const typedAt = (f: number, sceneSec: number, at: number, n: number) => {
	const t0 = snap(sceneSec + at / 30);
	const t = sceneSec + f / 30;
	return t < t0 ? 0 : Math.min(n, Math.floor((t - t0) / KEY_STEP + 1e-6) + 1);
};
/** Film seconds of each keystroke of the same typing. */
export const keyTimes = (sceneSec: number, at: number, n: number) => {
	const t0 = snap(sceneSec + at / 30);
	return Array.from({ length: n }, (_, i) => t0 + i * KEY_STEP);
};
