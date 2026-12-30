import { useEffect, useState } from 'react';
import { useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { savedConfig } from '../lib/summary';

/** FRG-30: saved settings of the classic gadget (undefined while loading, {} when none).
 * First the context's gadgetConfiguration; if it has neither the Forge nor the Connect settings, the resolver reads
 * the dashboard item properties directly (on the POC site the context came without the Connect settings). */
export function useGadgetConfig() {
  const context = useProductContext();
  const [raw, setRaw] = useState(undefined);
  useEffect(() => {
    if (!context || raw !== undefined) return;
    const fromContext = savedConfig(context.extensionContext?.gadgetConfiguration);
    if (fromContext) { setRaw(fromContext); return; }
    invoke('gadgetConfig')
      .then((r) => setRaw(r?.raw || {}))
      .catch(() => setRaw({}));
  }, [context]);
  return raw;
}
