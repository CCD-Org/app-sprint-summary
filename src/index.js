import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { CONNECT_CONFIG_KEY, FORGE_CONFIG_KEY, migrateGadget, normaliseConfig, orderSprints, savedConfig, shapeOf, sprintJql, summarise } from './lib/summary';

const MAX_ISSUES_PER_SPRINT = 2000;
const TIME_BUDGET_MS = 20000;

const resolver = new Resolver();

// All Jira calls as the viewer: the widget shows only boards, sprints and issues the viewer can see.
async function jira(path, method = 'GET', body) {
  const res = await api.asUser().requestJira(path, {
    method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const msg = [...(data.errorMessages || []), ...Object.values(data.errors || {})].join('; ');
    throw new Error(msg || `Jira HTTP ${res.status}`);
  }
  return data;
}

const fail = (e) => ({ error: String(e?.message || e) });

resolver.define('searchBoards', async ({ payload }) => {
  try {
    const r = await jira(route`/rest/agile/1.0/board?name=${payload?.query || ''}&maxResults=50`);
    return { boards: (r.values || []).map((b) => ({ id: String(b.id), name: b.name, type: b.type, project: b.location?.projectKey || '' })) };
  } catch (e) { return fail(e); }
});

resolver.define('searchFilters', async ({ payload }) => {
  try {
    const r = await jira(route`/rest/api/3/filter/search?filterName=${payload?.query || ''}&maxResults=50&orderBy=name`);
    return { filters: (r.values || []).map((f) => ({ id: String(f.id), name: f.name })) };
  } catch (e) { return fail(e); }
});

/** Statuses on the board's columns (for the column definitions), with their categories. */
resolver.define('boardStatuses', async ({ payload }) => {
  try {
    const id = String(payload?.boardId || '');
    if (!/^\d+$/.test(id)) return { statuses: [] };
    const [conf, all] = await Promise.all([jira(route`/rest/agile/1.0/board/${id}/configuration`), jira(route`/rest/api/3/status`)]);
    const onBoard = new Set((conf.columnConfig?.columns || []).flatMap((c) => (c.statuses || []).map((s) => String(s.id))));
    const statuses = all
      .filter((s) => onBoard.has(String(s.id)))
      .map((s) => ({ id: String(s.id), name: s.name, category: s.statusCategory?.key || '' }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { statuses };
  } catch (e) { return fail(e); }
});

/** FRG-30: zapisane ustawienia gadzetu klasycznego wprost z wlasciwosci elementu dashboardu - zapas, gdy
 * gadgetConfiguration w kontekscie nie zawiera ustawien gadzetu Connect (na POC przyszlo puste). */
async function itemProperty(dashboardId, itemId, key) {
  const res = await api.asUser().requestJira(route`/rest/api/3/dashboard/${dashboardId}/items/${itemId}/properties/${key}`, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`Jira HTTP ${res.status}`);
  return (await res.json()).value;
}

resolver.define('gadgetConfig', async ({ context }) => {
  try {
    const ext = context?.extension || {};
    const dashboardId = String(ext.dashboard?.id ?? ext.dashboardId ?? '');
    const itemId = String(ext.gadget?.id ?? ext.gadgetId ?? '');
    if (!/^\d+$/.test(dashboardId) || !/^\d+$/.test(itemId)) return { raw: null, reason: 'no dashboard item in context' };
    const [forge, connect] = await Promise.all([
      itemProperty(dashboardId, itemId, FORGE_CONFIG_KEY),
      itemProperty(dashboardId, itemId, CONNECT_CONFIG_KEY),
    ]);
    return { raw: savedConfig({ [FORGE_CONFIG_KEY]: forge, [CONNECT_CONFIG_KEY]: connect }) };
  } catch (e) { return fail(e); }
});

async function allSprints(boardId) {
  const out = [];
  let startAt = 0;
  for (;;) {
    const r = await jira(route`/rest/agile/1.0/board/${boardId}/sprint?state=active,future,closed&startAt=${startAt}&maxResults=50`);
    out.push(...(r.values || []));
    if (r.isLast !== false || !(r.values || []).length) return out;
    startAt += r.values.length;
  }
}

// Sprint issues on this board: JQL search (sprint + board filter); the agile board-sprint-issue endpoint is being removed.
async function sprintIssues(jql, fields, budget) {
  const issues = [];
  let nextPageToken;
  do {
    const r = await jira(route`/rest/api/3/search/jql`, 'POST', { jql, fields, maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) });
    issues.push(...(r.issues || []));
    nextPageToken = r.nextPageToken;
    if (nextPageToken && (issues.length >= MAX_ISSUES_PER_SPRINT || budget())) return { issues, truncated: true };
  } while (nextPageToken);
  return { issues, truncated: false };
}

resolver.define('getSummary', async ({ payload }) => {
  try {
    const started = Date.now();
    const budget = () => Date.now() - started > TIME_BUDGET_MS;
    const { config, errors } = normaliseConfig(payload?.config);
    if (errors.length) return { error: errors.join(' ') };
    const [board, conf] = await Promise.all([
      jira(route`/rest/agile/1.0/board/${config.boardId}`),
      jira(route`/rest/agile/1.0/board/${config.boardId}/configuration`),
    ]);
    if (board.type === 'kanban') return { error: `${board.name} is a Kanban board - it has no sprints.` };
    const spField = conf.estimation?.type === 'field' ? conf.estimation.field?.fieldId : null;
    if (config.storyPoints && !spField) return { error: `${board.name} does not estimate with a field - use items count.` };
    const filterJql = config.filterId ? (await jira(route`/rest/api/3/filter/${config.filterId}`)).jql || '' : '';
    const fields = ['status', ...(spField ? [spField] : [])];
    const rows = [];
    let truncated = false;
    for (const s of orderSprints(await allSprints(config.boardId), config.closedSprints)) {
      const r = await sprintIssues(sprintJql(filterJql, { sprintId: s.id, boardFilterId: conf.filter?.id }), fields, budget);
      truncated = truncated || r.truncated;
      rows.push({ id: String(s.id), name: s.name, state: s.state, ...summarise(r.issues, config.columns, spField) });
      if (budget()) { truncated = true; break; }
    }
    return {
      board: { id: String(board.id), name: board.name },
      estimation: spField ? conf.estimation.field?.displayName || 'Story points' : null,
      rows, truncated,
    };
  } catch (e) { return fail(e); }
});

export const handler = resolver.getDefinitions();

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
