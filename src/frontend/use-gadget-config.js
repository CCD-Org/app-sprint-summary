import { useEffect, useState } from 'react';
import { useProductContext } from '@forge/react';
import { savedConfig } from '../lib/summary';
import { gadgetConfig } from '../lib/jira-data';
import { jira } from './jira';

/** FRG-30: saved settings of the classic gadget (undefined while loading, {} when none).
 * First the context's gadgetConfiguration; if it has neither the Forge nor the Connect settings, it reads
 * the dashboard item properties directly (FRG-37: from the browser) (on the POC site the context came without the Connect settings). */
export function useGadgetConfig() {
  const context = useProductContext();
  const [raw, setRaw] = useState(undefined);
  useEffect(() => {
    if (!context || raw !== undefined) return;
    const fromContext = savedConfig(context.extensionContext?.gadgetConfiguration);
    if (fromContext) { setRaw(fromContext); return; }
    const ext = context.extension || {};
    gadgetConfig(jira, ext.dashboard?.id ?? ext.dashboardId, ext.gadget?.id ?? ext.gadgetId)
      .then((r) => setRaw(r?.raw || {}))
      .catch(() => setRaw({}));
  }, [context]);
  return raw;
}
