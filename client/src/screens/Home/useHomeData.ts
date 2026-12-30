import { useCallback, useEffect, useRef, useState } from 'react';
import { useFeatures } from '../../context/CapabilitiesContext';
import { clipboardApi, type ClipboardItem } from '../../utils/api_request/clipboard';
import { cronApi, type CronSummary } from '../../utils/api_request/cron';
import { healthApi, type HealthSnapshot } from '../../utils/api_request/health';
import { hostingApi, type Deployment } from '../../utils/api_request/hosting';
import { terminalApi, type TerminalSession } from '../../utils/api_request/terminal';
import usePolling from '../System/usePolling';

export const HOME_POLL_MS = 20_000;
const CLIPBOARD_RECENT = 4;
const FEATURES = ['health', 'clipboard', 'devTerminal', 'hosting', 'cronJobs'] as const;

export type HomeData = {
	health: HealthSnapshot | null;
	sessions: TerminalSession[] | null;
	apps: Deployment[] | null;
	clips: ClipboardItem[] | null;
	cron: CronSummary | null;
	loaded: boolean;
	/** The latest refresh failed for the clipboard (the list keeps its last good value, if any). */
	clipsFailed: boolean;
	refresh: () => void;
};

/**
 * Everything the signed-in home page shows, fetched together and refreshed every 20 s while the page is visible.
 * Each source fails on its own: a missing feature or a failed request leaves that card empty (null), never the page.
 */
export default function useHomeData(): HomeData {
	const features = useFeatures(FEATURES);
	const [health, setHealth] = useState<HealthSnapshot | null>(null);
	const [sessions, setSessions] = useState<TerminalSession[] | null>(null);
	const [apps, setApps] = useState<Deployment[] | null>(null);
	const [clips, setClips] = useState<ClipboardItem[] | null>(null);
	const [cron, setCron] = useState<CronSummary | null>(null);
	const [loaded, setLoaded] = useState(false);
	const [clipsFailed, setClipsFailed] = useState(false);
	const alive = useRef(true);
	useEffect(() => {
		alive.current = true;
		return () => {
			alive.current = false;
		};
	}, []);
	const refresh = useCallback(() => {
		const keep =
			<T>(set: (value: T) => void) =>
			(value: T) =>
				alive.current && set(value);
		const jobs: Promise<unknown>[] = [];
		if (features.health) jobs.push(healthApi.snapshot().then(keep(setHealth), () => undefined));
		if (features.devTerminal)
			jobs.push(
				terminalApi.sessions().then(
					(body) => keep(setSessions)(body.sessions ?? []),
					() => undefined,
				),
			);
		if (features.hosting)
			jobs.push(
				hostingApi.list().then(
					(body) => keep(setApps)(body.apps ?? []),
					() => undefined,
				),
			);
		if (features.clipboard)
			jobs.push(
				clipboardApi.history({ limit: CLIPBOARD_RECENT, sort: 'newest' }).then(
					(body) => {
						keep(setClips)(body.items ?? []);
						keep(setClipsFailed)(false);
					},
					() => keep(setClipsFailed)(true),
				),
			);
		if (features.cronJobs) jobs.push(cronApi.summary().then(keep(setCron), () => undefined));
		void Promise.allSettled(jobs).then(() => alive.current && setLoaded(true));
	}, [features.health, features.devTerminal, features.hosting, features.clipboard, features.cronJobs]);
	useEffect(refresh, [refresh]);
	usePolling(refresh, HOME_POLL_MS, true);
	return { health, sessions, apps, clips, cron, loaded, clipsFailed, refresh };
}
