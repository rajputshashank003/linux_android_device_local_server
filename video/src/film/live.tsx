/* Live UI: clips recorded from the real app (capture/motion.spec.ts), played in a window or a phone with the real
   pointer, click ripples and a send flourish drawn on top. Every keystroke and click of a clip maps to film time
   (liveEvents), so Film.tsx plays one key sound per real keystroke and one click per real click. */
import type React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { BrowserWindow, Camera, Cursor, D, OUT, PHONE, Phone, WIN, WK, ease, lerp, toScreen, world, type Cam } from './kit';

const fps = 30; // scene units

export type Ptr = { t: number; x: number; y: number; down: boolean };
export type ClipData = {
	duration: number;
	pointer: Ptr[];
	keys?: { t: number; key: string }[];
	clicks?: { t: number; x: number; y: number; w: number; h: number; label: string }[];
};
/** A piece of a recording: starts at scene frame `at` (30 fps units), plays from clip second `from` at `rate`, for `len` frames. */
export type Seg = { at: number; from: number; rate: number; len: number; cut?: boolean };
/** Holds the frame at clip second `from` for `len` frames (the send flourish plays over it). */
export const hold = (at: number, from: number, len: number): Seg => ({ at, from, rate: 0.001, len, cut: true });

export const ptrAt = (log: Ptr[], t: number): Ptr => {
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

/** Buttons that send: Agentic's Send and Home's ask button. */
export const SEND_LABEL = /^(Send|Ask|Open in Agentic)/;

const segAt = (segs: Seg[], f: number) => [...segs].reverse().find((s) => f >= s.at) ?? segs[0];
/** Clip second shown at scene frame f. */
export const clipTime = (segs: Seg[], f: number) => {
	const s = segAt(segs, f);
	return s.from + ((Math.min(f, s.at + s.len) - s.at) / 30) * s.rate;
};
/** Scene frame at which clip second t is shown, or null if no segment shows it. */
export const sceneFrame = (segs: Seg[], t: number) => {
	for (const s of segs) {
		const end = s.from + (s.len / 30) * s.rate;
		if (t >= s.from && t < end) return s.at + ((t - s.from) / s.rate) * 30;
	}
	return null;
};

/** Film seconds of every keystroke and click a scene shows (for Film.tsx's sounds). */
export function liveEvents(sceneSec: number, segs: Seg[], clip: ClipData) {
	const film = (t: number) => {
		const f = sceneFrame(segs, t);
		return f === null ? null : sceneSec + f / 30;
	};
	const keys = (clip.keys ?? []).flatMap((k) => {
		const t = film(k.t);
		return t === null ? [] : [{ t, key: k.key }];
	});
	const downs: number[] = [];
	clip.pointer.forEach((p, i) => {
		if (p.down && (i === 0 || !clip.pointer[i - 1].down)) {
			const t = film(p.t);
			if (t !== null) downs.push(t);
		}
	});
	const sends = (clip.clicks ?? []).flatMap((c) => {
		const t = SEND_LABEL.test(c.label) ? film(c.t) : null;
		return t === null ? [] : [t];
	});
	return { keys, downs, sends };
}

/** Scene frames at which the pointer goes down. */
const downFrames = (segs: Seg[], clip: ClipData) =>
	clip.pointer.flatMap((p, i) => {
		if (!p.down || (i > 0 && clip.pointer[i - 1].down)) return [];
		const f = sceneFrame(segs, p.t);
		return f === null ? [] : [f];
	});

/** The clip's segments, each fading in over the one before it. */
function Footage({ src, segs, width, height, fade = 5 }: { src: string; segs: Seg[]; width: number; height: number; fade?: number }) {
	const { fps: real } = useVideoConfig();
	const k = real / 30;
	return (
		<>
			{segs.map((s, i) => (
				<Sequence key={i} from={Math.round(s.at * k)} durationInFrames={Math.max(1, Math.round((s.len + (i < segs.length - 1 && !segs[i + 1].cut ? fade + 1 : 0)) * k))} layout='none'>
					<FadeIn frames={i === 0 || s.cut ? 0 : fade}>
						<OffthreadVideo muted src={staticFile(src)} startFrom={Math.round(s.from * real)} playbackRate={s.rate} style={{ width, height, display: 'block' }} />
					</FadeIn>
				</Sequence>
			))}
		</>
	);
}
function FadeIn({ frames, children }: { frames: number; children: React.ReactNode }) {
	const local = useLocalF();
	const o = frames === 0 ? 1 : Math.min(1, local / frames);
	return <div style={{ position: 'absolute', inset: 0, opacity: o }}>{children}</div>;
}
const useLocalF = () => {
	const frame = useCurrentFrame();
	const { fps: real } = useVideoConfig();
	return (frame * 30) / real;
};

/** The send button's arrow leaves through the top, a fresh one rises in, and one soft ring opens around it. */
function SendFlourish({ f, at, box, bg, ink }: { f: number; at: number; box: { x: number; y: number; w: number; h: number }; bg: string; ink: string }) {
	const d = f - at;
	if (d < -1 || d > 15) return null;
	const size = Math.min(box.w, box.h);
	const cx = box.x + box.w / 2;
	const cy = box.y + box.h / 2;
	const press = d < 0 ? 1 : 1 - 0.12 * Math.max(0, 1 - Math.abs(d - 2) / 4);
	const out = ease(d, 0, 7, OUT);
	const back = spring({ frame: d - 5, fps, config: { damping: 13, stiffness: 260, mass: 0.45 } });
	const ring = ease(d, 1, 15, OUT);
	const cover = 1 - ease(d, 13, 15);
	const arrow = (y: number, o: number, blur = 0) => (
		<svg
			width={size * 0.5}
			height={size * 0.5}
			viewBox='0 0 24 24'
			fill='none'
			stroke={ink}
			strokeWidth='2.4'
			strokeLinecap='round'
			strokeLinejoin='round'
			style={{ position: 'absolute', left: size * 0.25, top: size * 0.25 + y, opacity: o, filter: blur ? `blur(${blur}px)` : undefined }}>
			<path d='m5 12 7-7 7 7' />
			<path d='M12 19V5' />
		</svg>
	);
	return (
		<>
			<div
				style={{
					position: 'absolute',
					left: cx - size / 2,
					top: cy - size / 2,
					width: size,
					height: size,
					borderRadius: '50%',
					border: `${1.5 / WK}px solid ${D.accent}`,
					transform: `scale(${1 + ring * 0.9})`,
					opacity: d < 1 ? 0 : 0.55 * (1 - ring),
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: cx - size / 2,
					top: cy - size / 2,
					width: size,
					height: size,
					borderRadius: '50%',
					background: bg,
					overflow: 'hidden',
					transform: `scale(${press})`,
					opacity: cover,
					boxShadow: d > 0 && d < 13 ? `0 0 ${18 * (1 - ring)}px ${D.accent}88` : undefined,
				}}>
				{arrow(-size * 1.05 * out, 1 - out * 0.6)}
				{[0.18, 0.36].map((lag, i) => (d > 0 && out < 1 ? <span key={i}>{arrow(-size * 1.05 * Math.max(0, out - lag), 0.25 * (1 - out), 1.5)}</span> : null))}
				{d >= 5 ? arrow(size * 0.9 * (1 - Math.min(1, back)), Math.min(1, back)) : null}
			</div>
		</>
	);
}

/** Camera that follows the smoothed real pointer, zoomed by clip time (zoom also smoothed). */
function followCam(
	f: number,
	segs: Seg[],
	clip: ClipData,
	zoomAt: (t: number) => number,
	toWorld: (x: number, y: number) => { x: number; y: number },
	focusAt?: (t: number) => { x: number; y: number } | null,
	pull = 0.7,
	spread = 18,
	center = { x: 960, y: 540 },
): Cam {
	// Gaussian smoothing on the 60 fps frame grid. Every sample time is f + o with o a multiple of 0.5 (one frame),
	// so as f advances one frame each sample moves exactly one slot and a stepped zoom or focus crosses the same
	// number of samples every frame. (A 5-sample average, and then a 0.4-spaced zoom grid, moved the camera in
	// 1,1,1,2 bursts: visible judder whenever it zoomed while the pointer moved.)
	const sigma = Math.max(2, spread / 2);
	const zsigma = sigma * 0.8;
	let wsum = 0;
	let zsum = 0;
	let px = 0;
	let py = 0;
	let s = 0;
	for (let o = -3 * sigma; o <= 3 * sigma; o += 0.5) {
		const t = clipTime(segs, f + o);
		const w = Math.exp(-(o * o) / (2 * sigma * sigma));
		const q = focusAt?.(t) ?? ptrAt(clip.pointer, t);
		const wq = toWorld(q.x, q.y);
		px += w * wq.x;
		py += w * wq.y;
		wsum += w;
		const wz = Math.exp(-(o * o) / (2 * zsigma * zsigma));
		s += wz * zoomAt(t);
		zsum += wz;
	}
	px /= wsum;
	py /= wsum;
	s /= zsum;
	const k = Math.min(1, Math.max(0, (s - 1) / 0.45)) * pull;
	return { s, cx: lerp(center.x, px, k), cy: lerp(center.y, py, k) };
}

export type SendStyle = { bg: string; ink: string };

/** A recorded desktop clip in a browser window, with the real pointer and send flourishes. */
export function LiveDesk({
	f,
	clip,
	src,
	segs,
	zoomAt,
	focusAt,
	pull = 0.7,
	spread = 18,
	url,
	send,
	cam: camOverride,
	cursor = true,
	children,
}: {
	f: number;
	clip: ClipData;
	src: string;
	segs: Seg[];
	zoomAt: (t: number) => number;
	/** Where the camera looks instead of the pointer (clip CSS px), e.g. at an answer. */
	focusAt?: (t: number) => { x: number; y: number } | null;
	/** How far the camera leans toward the pointer (0–1), and over how many frames its path is smoothed. */
	pull?: number;
	spread?: number;
	url: string;
	send?: SendStyle;
	cam?: (c: Cam) => Cam;
	cursor?: boolean;
	children?: React.ReactNode;
}) {
	const base = followCam(f, segs, clip, zoomAt, world, focusAt, pull, spread);
	const cam = camOverride ? camOverride(base) : base;
	const vt = clipTime(segs, f);
	const p = ptrAt(clip.pointer, vt);
	const cur = toScreen(world(p.x, p.y), cam);
	const downs = downFrames(segs, clip);
	const sends = (clip.clicks ?? []).flatMap((c) => {
		const at = SEND_LABEL.test(c.label) ? sceneFrame(segs, c.t) : null;
		return at === null ? [] : [{ at, box: c }];
	});
	return (
		<AbsoluteFill>
			<Camera cam={cam}>
				<BrowserWindow src='' url={url}>
					<Footage src={src} segs={segs} width={WIN.w} height={900 * WK} />
					{send ? (
						<div style={{ position: 'absolute', left: 0, top: 0, width: 1440, height: 900, transform: `scale(${WK})`, transformOrigin: '0 0' }}>
							{sends.map((s) => (
								<SendFlourish key={s.at} f={f} at={s.at} box={s.box} bg={send.bg} ink={send.ink} />
							))}
						</div>
					) : null}
				</BrowserWindow>
				{children}
			</Camera>
			{cursor ? <Cursor f={f} p={cur} name='You' color={D.accentDeep} clicks={downs} opacity={ease(f, 0, 6)} /> : null}
		</AbsoluteFill>
	);
}

/** A recorded phone clip inside the phone frame, with a fingertip where the real touches were. */
export function LivePhone({ f, clip, src, segs, x, y, scale = 1, touches = true, children }: { f: number; clip: ClipData; src: string; segs: Seg[]; x: number; y: number; scale?: number; touches?: boolean; children?: React.ReactNode }) {
	const vt = clipTime(segs, f);
	const p = ptrAt(clip.pointer, vt);
	const k = PHONE.w / 390;
	const downs = downFrames(segs, clip);
	const lastDown = [...downs].reverse().find((d) => d <= f);
	const pressed = p.down;
	const ring = lastDown === undefined ? 1 : ease(f, lastDown, lastDown + 14, OUT);
	return (
		<Phone src='' x={x} y={y} scale={scale}>
			<Footage src={src} segs={segs} width={PHONE.w} height={(844 * PHONE.w) / 390} />
			{children}
			{touches && f > segs[0].at + 2 ? (
				<>
					{ring < 1 ? (
						<div style={{ position: 'absolute', left: p.x * k - 30 * (0.6 + ring), top: p.y * k - 30 * (0.6 + ring), width: 60 * (0.6 + ring), height: 60 * (0.6 + ring), borderRadius: '50%', border: '2px solid rgba(255,255,255,0.8)', opacity: 0.6 * (1 - ring) }} />
					) : null}
					<div
						style={{
							position: 'absolute',
							left: p.x * k - 22,
							top: p.y * k - 22,
							width: 44,
							height: 44,
							borderRadius: '50%',
							background: 'rgba(255,255,255,0.22)',
							border: '1.5px solid rgba(255,255,255,0.55)',
							boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
							transform: `scale(${pressed ? 0.82 : 1})`,
						}}
					/>
				</>
			) : null}
		</Phone>
	);
}
