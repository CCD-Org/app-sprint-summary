// Sprint summary - pure logic (no Forge imports), unit-tested in test/summary.test.mjs.

export const LIMITS = { columns: 8, closedSprints: 20, pageSize: 50 };

const int = (v, def, min, max) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : def;
};
const digits = (v) => (/^\d+$/.test(String(v ?? '').trim()) ? String(v).trim() : '');

/** Widget configuration, as saved by the edit view. Returns { config, errors }. */
export function normaliseConfig(raw = {}) {
  const errors = [];
  const columns = (Array.isArray(raw.columns) ? raw.columns : [])
    .map((c) => ({ name: String(c?.name || '').trim().slice(0, 40), statuses: [...new Set((c?.statuses || []).map(String).filter((s) => /^\d+$/.test(s)))] }))
    .filter((c) => c.name || c.statuses.length);
  const config = {
    boardId: digits(raw.boardId),
    boardName: String(raw.boardName || ''),
    filterId: digits(raw.filterId),
    filterName: String(raw.filterName || ''),
    columns: columns.slice(0, LIMITS.columns),
    showTotal: raw.showTotal !== false,
    showNotEstimated: raw.showNotEstimated !== false,
    closedSprints: int(raw.closedSprints, 2, 0, LIMITS.closedSprints),
    storyPoints: raw.storyPoints === true,
    items: raw.items !== false,
    pageSize: int(raw.pageSize, 10, 1, LIMITS.pageSize),
  };
  if (!config.boardId) errors.push('Select a board.');
  if (columns.length > LIMITS.columns) errors.push(`At most ${LIMITS.columns} columns.`);
  config.columns.forEach((c, i) => {
    if (!c.name) errors.push(`Column ${i + 1}: enter a name.`);
    if (!c.statuses.length) errors.push(`Column ${c.name || i + 1}: choose at least one status.`);
  });
  if (!config.storyPoints && !config.items) errors.push('Choose story points, items count or both.');
  return { config, errors };
}

/** Default columns from the statuses' categories: OPEN = not done, DONE = done. statuses: [{id, category}] */
export function defaultColumns(statuses = []) {
  const open = statuses.filter((s) => s.category !== 'done').map((s) => String(s.id));
  const done = statuses.filter((s) => s.category === 'done').map((s) => String(s.id));
  return [{ name: 'OPEN', statuses: open }, { name: 'DONE', statuses: done }].filter((c) => c.statuses.length);
}

const time = (s, ...fields) => {
  for (const f of fields) if (s[f]) return Date.parse(s[f]);
  return 0;
};

/** Rows to show, like the board: the last `closedCount` closed sprints (oldest first), then active, then future (board order). */
export function orderSprints(sprints = [], closedCount = 2) {
  const closed = sprints.filter((s) => s.state === 'closed')
    .sort((a, b) => time(b, 'completeDate', 'endDate') - time(a, 'completeDate', 'endDate'))
    .slice(0, closedCount)
    .reverse();
  const active = sprints.filter((s) => s.state === 'active').sort((a, b) => time(a, 'startDate') - time(b, 'startDate'));
  const future = sprints.filter((s) => s.state === 'future');
  return [...closed, ...active, ...future];
}

/** Story points of an issue, or null when not estimated. */
export function pointsOf(fields, spField) {
  const v = spField ? fields?.[spField] : null;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Aggregates one sprint's issues: [{ fields: { status: { id }, [spField]: number } }] */
export function summarise(issues, columns, spField) {
  const zero = () => ({ count: 0, points: 0 });
  const cells = columns.map(zero);
  const total = zero();
  let notEstimated = 0;
  for (const i of issues) {
    const status = String(i.fields?.status?.id ?? '');
    const pts = pointsOf(i.fields, spField);
    if (pts === null) notEstimated += 1;
    total.count += 1;
    total.points += pts || 0;
    columns.forEach((c, k) => {
      if (c.statuses.includes(status)) { cells[k].count += 1; cells[k].points += pts || 0; }
    });
  }
  const round = (c) => ({ ...c, points: Math.round(c.points * 10) / 10 });
  return { cells: cells.map(round), total: round(total), notEstimated };
}

/** Cell text like the old gadget: "SP (CT)", "SP" or "(CT)". */
export function formatCell(cell, { storyPoints, items }) {
  const parts = [];
  if (storyPoints) parts.push(String(cell.points));
  if (items) parts.push(`(${cell.count})`);
  return parts.join(' ');
}

export const measureHint = ({ storyPoints, items }) => [storyPoints ? 'SP' : '', items ? '(CT)' : ''].filter(Boolean).join(' ');

/** JQL for a sprint's issues on the board: no sub-tasks, optionally narrowed by a saved filter's JQL. */
export function sprintJql(filterJql, { sprintId, boardFilterId } = {}) {
  const parts = [];
  if (sprintId !== undefined) parts.push(`sprint = ${Number(sprintId)}`);
  if (boardFilterId !== undefined && boardFilterId !== null) parts.push(`filter = ${Number(boardFilterId)}`);
  parts.push('issuetype not in subTaskIssueTypes()');
  const extra = String(filterJql || '').replace(/\s+ORDER\s+BY\s+[\s\S]*$/i, '').trim();
  if (extra) parts.push(`(${extra})`);
  return parts.join(' AND ');
}

/** FRG-30: konfiguracja gadzetu Connect "Sprint Summary Gadget" (wlasciwosc elementu dashboardu `configuration`)
 * -> surowa konfiguracja widgetu (wejscie normaliseConfig). Pomija autoUpdate i pelna liste statusow tablicy. */
export function fromConnectConfig(c = {}) {
  const raw = c && typeof c === 'object' ? c : {};
  const ids = (list) => (Array.isArray(list) ? list : []).flatMap((s) => (Array.isArray(s?.value) ? s.value : [s?.value]));
  return {
    boardId: raw.board?.value?.id != null ? String(raw.board.value.id) : '',
    boardName: raw.board?.value?.name || raw.board?.label || '',
    filterId: raw.filter?.value?.id != null ? String(raw.filter.value.id) : '',
    filterName: raw.filter?.value?.name || raw.filter?.label || '',
    columns: (Array.isArray(raw.columns) ? raw.columns : []).map((col) => ({ name: col?.column || '', statuses: ids(col?.statuses) })),
    showTotal: raw.showTotal,
    showNotEstimated: raw.showNotEstimated,
    closedSprints: raw.closedSprints,
    storyPoints: raw.storyPoints,
    items: raw.itemsCount,
    pageSize: raw.recordsPerPage,
  };
}

/** Wlasciwosc elementu dashboardu, pod ktora gadzet Forge zapisuje konfiguracje. Inna niz Connect ('configuration'),
 * zeby pierwszy zapis w Forge nie nadpisal ustawien Connect (zostaja jako zapas). */
export const FORGE_CONFIG_KEY = 'forgeConfig';
export const CONNECT_CONFIG_KEY = 'configuration';

const parsed = (v) => {
  if (typeof v !== 'string') return v && typeof v === 'object' ? v : null;
  try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : null; } catch { return null; }
};

/** Wlasciwosci elementu dashboardu (gadgetConfiguration gadzetu klasycznego albo source.dashboardItem.properties
 * migracji; wartosci JSON moga przyjsc jako tekst) -> surowa konfiguracja widgetu albo null, gdy nic nie zapisano.
 * Pierwszenstwo: zapis Forge, potem konfiguracja gadzetu Connect. */
export function savedConfig(properties) {
  // Klasyczny gadgetConfiguration bywa lista preferencji [{ name, value }] zamiast obiektu (rozne strony dokumentacji).
  const list = Array.isArray(properties) ? Object.fromEntries(properties.filter((p) => p && p.name).map((p) => [p.name, p.value])) : null;
  const props = list || (properties && typeof properties === 'object' ? properties : {});
  const forge = parsed(props[FORGE_CONFIG_KEY]);
  if (forge) return forge;
  const connect = parsed(props[CONNECT_CONFIG_KEY]);
  return connect ? fromConnectConfig(connect) : null;
}

/** FRG-35: zrodlo migracji z wywolania Forge - dokumentacja: { source }, ale bez gwarancji opakowania (payload/body). */
export function migrationSource(event) {
  const e = event && typeof event === 'object' ? event : {};
  return e.source || e.payload?.source || e.body?.source || e.event?.source || null;
}

/** Wejscie migracji gadzetu -> { status: 'READY', result } (zawsze READY: bez ustawien widget poprosi o konfiguracje;
 * SKIPPED usunalby gadzet z dashboardu). Ustawienia: wlasciwosci elementu dashboardu, w zapasie gadgetConfiguration. */
export function migrateGadget(event) {
  const source = migrationSource(event);
  const raw = savedConfig(source?.dashboardItem?.properties) || savedConfig(source?.gadget?.gadgetConfiguration);
  return { status: 'READY', result: raw ? normaliseConfig(raw).config : {} };
}

/** Ksztalt obiektu do logu (klucze i typy, bez wartosci - ustawienia klienta nie trafiaja do logow). */
export function shapeOf(v, depth = 3) {
  if (Array.isArray(v)) return depth ? [v.length ? shapeOf(v[0], depth - 1) : 'empty'] : 'array';
  if (v && typeof v === 'object') {
    return depth ? Object.fromEntries(Object.keys(v).slice(0, 20).map((k) => [k, shapeOf(v[k], depth - 1)])) : 'object';
  }
  return v === null ? 'null' : typeof v;
}

/** FRG-41: true only when the context says the Marketplace license is inactive. No license info (development/staging,
 * installation outside Marketplace) = not blocked. Field `active` (current), `isActive` (older contexts). */
export function licenseInactive(license) {
  if (!license || typeof license !== 'object') return false;
  if (typeof license.active === 'boolean') return !license.active;
  if (typeof license.isActive === 'boolean') return !license.isActive;
  return false;
}
