// FRG-37: Jira data is loaded in the browser (src/lib/jira-data.js via requestJira) - no resolver, no compute per view.
// On the server only the classic gadget -> widget migration (Jira invokes it during dashboard conversion).
import { migrateGadget, shapeOf } from './lib/summary';

/** FRG-30: migracja gadzetu klasycznego (zastepujacego gadzet Connect) do widgetu nowych dashboardow (Preview).
 * FRG-35: odporna na ksztalt wejscia i bledy - zawsze READY (bez ustawien widget poprosi o konfiguracje); w logu ksztalt
 * wejscia (klucze, bez wartosci) i wynik. Bez zapisow poza zwracanym wynikiem, wiec dryRun nie wymaga obslugi. */
export const migrate = async (event, context) => {
  try {
    const out = migrateGadget(event);
    console.log('migrate', JSON.stringify({ input: shapeOf(event), context: shapeOf(context, 2), dryRun: event?.dryRun,
      configured: Object.keys(out.result).length > 0 }));
    return out;
  } catch (e) {
    console.error('migrate failed', String(e?.stack || e), JSON.stringify({ input: shapeOf(event) }));
    return { status: 'READY', result: {} };
  }
};
