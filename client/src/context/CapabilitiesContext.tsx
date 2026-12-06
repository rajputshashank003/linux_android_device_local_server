import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { getCapabilities, type Capabilities } from '../utils/api_request/capabilities';
const CapabilitiesContext = createContext<Capabilities | null>(null);
export function CapabilitiesProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [capabilities, setCapabilities] = useState<Capabilities>({ devTerminal: false, management: false, preview: true, hosting: false });
  useEffect(() => { let active = true; void getCapabilities().then((value) => { if (active) setCapabilities(value); }); return () => { active = false; }; }, []);
  return <CapabilitiesContext.Provider value={capabilities}>{children}</CapabilitiesContext.Provider>;
}
export function useCapabilities(): Capabilities { const value = useContext(CapabilitiesContext); if (!value) throw new Error('useCapabilities must be used inside CapabilitiesProvider.'); return value; }
