import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CAPABILITIES_FALLBACK, getCapabilities, type Capabilities } from '../utils/api_request/capabilities';

type CapabilitiesState = { capabilities: Capabilities; loaded: boolean };

/** Exported only so the tool side panel can bridge the value into its separate React root. */
export const CapabilitiesContext = createContext<CapabilitiesState | null>(null);

type ProviderProps = {
	children: ReactNode;

	/** Fixed capabilities (tests, previews): skips the `/api/capabilities` request. */
	value?: Capabilities;
};

export function CapabilitiesProvider({ children, value }: ProviderProps): React.JSX.Element {
	const [capabilities, setCapabilities] = useState<Capabilities>(value ?? CAPABILITIES_FALLBACK);
	const [loaded, setLoaded] = useState(Boolean(value));
	useEffect(() => {
		if (value) {
			setCapabilities(value);
			setLoaded(true);
			return;
		}
		let active = true;
		void getCapabilities().then((next) => {
			if (!active) return;
			setCapabilities(next);
			setLoaded(true);
		});
		return () => {
			active = false;
		};
	}, [value]);
	const state = useMemo(() => ({ capabilities, loaded }), [capabilities, loaded]);
	return <CapabilitiesContext.Provider value={state}>{children}</CapabilitiesContext.Provider>;
}

function useCapabilitiesState(): CapabilitiesState {
	const value = useContext(CapabilitiesContext);
	if (!value) throw new Error('useCapabilities must be used inside CapabilitiesProvider.');
	return value;
}

export function useCapabilities(): Capabilities {
	return useCapabilitiesState().capabilities;
}

/**
 * Whether a server feature is on. Until `/api/capabilities` answers, features are assumed on so
 * controls do not flash in; afterwards only an explicit `true` enables a feature (legacy ui.html).
 */
export function useFeature(key: string): boolean {
	const { capabilities, loaded } = useCapabilitiesState();
	return !loaded || capabilities[key] === true;
}

export function useFeatures<K extends string>(keys: readonly K[]): Record<K, boolean> {
	const { capabilities, loaded } = useCapabilitiesState();
	const signature = keys.join('|');
	return useMemo(
		() => Object.fromEntries(signature.split('|').map((key) => [key, !loaded || capabilities[key] === true])) as Record<K, boolean>,
		[capabilities, loaded, signature],
	);
}
