// FRG-37: Jira data for the gadget, widget and settings - runs in the browser (requestJira from @forge/bridge, as the
// viewer), so it costs no Forge compute and has no 25 s function limit. The request function is injected: the
// frontend passes the bridge's requestJira, tests pass a fake.
import { CONNECT_CONFIG_KEY, FORGE_CONFIG_KEY, normaliseConfig, orderSprints, savedConfig, sprintJql, summarise } from './summary.js';

export const MAX_ISSUES_PER_SPRINT = 2000;
export const PARALLEL_SPRINTS = 4;
export const TIME_BUDGET_MS = 60000;

const q = encodeURIComponent;

/** Jira REST client over a fetch-like request(path, init) -> Response. */
export function jiraClient(request) {
  const call = async (path, method = 'GET', body) => {
    const res = await request(path, {
      method,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      const msg = [...(data.errorMessages || []), ...Object.values(data.errors || {})].join('; ');
      const err = new Error(msg || `Jira HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  };
  return call;
}

const fail = (e) => ({ error: String(e?.message || e) });

/** Runs fn over items with at most `limit` running at once; results in input order. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function searchBoards(jira, query = '') {
  try {
    const r = await jira(`/rest/agile/1.0/board?name=${q(query)}&maxResults=50`);
    return { boards: (r.values || []).map((b) => ({ id: String(b.id), name: b.name, type: b.type, project: b.location?.projectKey || '' })) };
  } catch (e) { return fail(e); }
}

export async function searchFilters(jira, query = '') {
  try {
    const r = await jira(`/rest/api/3/filter/search?filterName=${q(query)}&maxResults=50&orderBy=name`);
    return { filters: (r.values || []).map((f) => ({ id: String(f.id), name: f.name })) };
  } catch (e) { return fail(e); }
}

/** Statuses on the board's columns (for the column definitions), with their categories. */
export async function boardStatuses(jira, boardId) {
  try {
    const id = String(boardId || '');
    if (!/^\d+$/.test(id)) return { statuses: [] };
    const [conf, all] = await Promise.all([jira(`/rest/agile/1.0/board/${id}/configuration`), jira('/rest/api/3/status')]);
    const onBoard = new Set((conf.columnConfig?.columns || []).flatMap((c) => (c.statuses || []).map((s) => String(s.id))));
    const statuses = all
      .filter((s) => onBoard.has(String(s.id)))
      .map((s) => ({ id: String(s.id), name: s.name, category: s.statusCategory?.key || '' }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { statuses };
  } catch (e) { return fail(e); }
}

/** FRG-30: saved settings of the classic gadget straight from the dashboard item properties (the context's
 * gadgetConfiguration may come without the Connect settings). */
export async function gadgetConfig(jira, dashboardId, itemId) {
  const d = String(dashboardId ?? '');
  const i = String(itemId ?? '');
  if (!/^\d+$/.test(d) || !/^\d+$/.test(i)) return { raw: null, reason: 'no dashboard item in context' };
  const prop = (key) => jira(`/rest/api/3/dashboard/${d}/items/${i}/properties/${q(key)}`)
    .then((r) => r.value)
    .catch((e) => { if (e.status === 404) return undefined; throw e; });
  try {
    const [forge, connect] = await Promise.all([prop(FORGE_CONFIG_KEY), prop(CONNECT_CONFIG_KEY)]);
    return { raw: savedConfig({ [FORGE_CONFIG_KEY]: forge, [CONNECT_CONFIG_KEY]: connect }) };
  } catch (e) { return fail(e); }
}

async function allSprints(jira, boardId) {
  const out = [];
  let startAt = 0;
  for (;;) {
    const r = await jira(`/rest/agile/1.0/board/${boardId}/sprint?state=active,future,closed&startAt=${startAt}&maxResults=50`);
    out.push(...(r.values || []));
    if (r.isLast !== false || !(r.values || []).length) return out;
    startAt += r.values.length;
  }
}

// Sprint issues on this board: JQL search (sprint + board filter); the agile board-sprint-issue endpoint is being removed.
async function sprintIssues(jira, jql, fields, budget) {
  const issues = [];
  let nextPageToken;
  do {
    const r = await jira('/rest/api/3/search/jql', 'POST', { jql, fields, maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) });
    issues.push(...(r.issues || []));
    nextPageToken = r.nextPageToken;
    if (nextPageToken && (issues.length >= MAX_ISSUES_PER_SPRINT || budget())) return { issues, truncated: true };
  } while (nextPageToken);
  return { issues, truncated: false };
}

/** Sprint rows for the saved configuration; sprints are loaded in parallel (PARALLEL_SPRINTS at once). */
export async function getSummary(jira, rawConfig, now = Date.now) {
  try {
    const started = now();
    const budget = () => now() - started > TIME_BUDGET_MS;
    const { config, errors } = normaliseConfig(rawConfig);
    if (errors.length) return { error: errors.join(' ') };
    const [board, conf] = await Promise.all([
      jira(`/rest/agile/1.0/board/${config.boardId}`),
      jira(`/rest/agile/1.0/board/${config.boardId}/configuration`),
    ]);
    if (board.type === 'kanban') return { error: `${board.name} is a Kanban board - it has no sprints.` };
    const spField = conf.estimation?.type === 'field' ? conf.estimation.field?.fieldId : null;
    if (config.storyPoints && !spField) return { error: `${board.name} does not estimate with a field - use items count.` };
    const [filter, sprints] = await Promise.all([
      config.filterId ? jira(`/rest/api/3/filter/${config.filterId}`) : Promise.resolve({}),
      allSprints(jira, config.boardId),
    ]);
    const fields = ['status', ...(spField ? [spField] : [])];
    const results = await mapLimit(orderSprints(sprints, config.closedSprints), PARALLEL_SPRINTS, async (s) => {
      if (budget()) return null;
      const r = await sprintIssues(jira, sprintJql(filter.jql || '', { sprintId: s.id, boardFilterId: conf.filter?.id }), fields, budget);
      return { truncated: r.truncated, row: { id: String(s.id), name: s.name, state: s.state, ...summarise(r.issues, config.columns, spField) } };
    });
    const done = results.filter(Boolean);
    return {
      board: { id: String(board.id), name: board.name },
      estimation: spField ? conf.estimation.field?.displayName || 'Story points' : null,
      rows: done.map((x) => x.row),
      truncated: done.length < results.length || done.some((x) => x.truncated),
    };
  } catch (e) { return fail(e); }
}
