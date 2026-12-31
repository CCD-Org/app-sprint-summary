import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardStatuses, gadgetConfig, getSummary, jiraClient, mapLimit, PARALLEL_SPRINTS } from '../src/lib/jira-data.js';

// Fake Jira: route table path -> body (or function(body) -> body); counts concurrent calls.
function fakeJira(routes) {
  const state = { calls: [], running: 0, maxRunning: 0 };
  const request = async (path, init = {}) => {
    state.calls.push(path);
    state.running += 1;
    state.maxRunning = Math.max(state.maxRunning, state.running);
    await new Promise((r) => setTimeout(r, 5));
    state.running -= 1;
    const key = Object.keys(routes).find((k) => path === k || path.startsWith(k));
    if (!key) return { ok: false, status: 404, text: async () => JSON.stringify({ errorMessages: ['not found'] }) };
    const v = routes[key];
    const body = typeof v === 'function' ? v(init.body ? JSON.parse(init.body) : undefined) : v;
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  return { jira: jiraClient(request), state };
}

const sprint = (id, state, end) => ({ id, name: `S${id}`, state, completeDate: end, endDate: end, startDate: end });

test('mapLimit keeps order and the concurrency limit', async () => {
  let running = 0; let max = 0;
  const out = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (x) => {
    running += 1; max = Math.max(max, running);
    await new Promise((r) => setTimeout(r, 3));
    running -= 1;
    return x * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12, 14]);
  assert.equal(max, 3);
});

test('getSummary: sprints in parallel, rows in sprint order, filter JQL applied', async () => {
  const sprints = [sprint(1, 'closed', '2026-10-01'), sprint(2, 'closed', '2026-10-15'), sprint(3, 'closed', '2026-11-01'),
    sprint(4, 'closed', '2026-11-15'), sprint(5, 'active', '2026-12-01'), sprint(6, 'future', '2026-12-15')];
  const jqls = [];
  const { jira, state } = fakeJira({
    '/rest/agile/1.0/board/7/configuration': { filter: { id: 99 }, estimation: { type: 'field', field: { fieldId: 'customfield_1', displayName: 'Story Points' } } },
    '/rest/agile/1.0/board/7/sprint': { values: sprints, isLast: true },
    '/rest/agile/1.0/board/7': { id: 7, name: 'Team board', type: 'scrum' },
    '/rest/api/3/filter/5': { jql: 'project = X ORDER BY rank' },
    '/rest/api/3/search/jql': (body) => {
      jqls.push(body.jql);
      return { issues: [{ fields: { status: { id: '10' }, customfield_1: 3 } }, { fields: { status: { id: '20' }, customfield_1: null } }] };
    },
  });
  const raw = { boardId: '7', boardName: 'Team board', filterId: '5', closedSprints: 4, storyPoints: true, showTotal: true,
    columns: [{ name: 'Open', statuses: ['10'] }, { name: 'Done', statuses: ['20'] }] };
  const r = await getSummary(jira, raw);
  assert.equal(r.error, undefined, r.error);
  assert.deepEqual(r.rows.map((x) => x.name), ['S1', 'S2', 'S3', 'S4', 'S5', 'S6']);
  assert.equal(r.estimation, 'Story Points');
  assert.equal(r.truncated, false);
  assert.equal(jqls.length, 6);
  assert.ok(jqls.every((j) => j.includes('filter = 99') && j.includes('(project = X)') && !/ORDER BY/i.test(j)));
  assert.ok(state.maxRunning > 1 && state.maxRunning <= Math.max(PARALLEL_SPRINTS, 2), `max ${state.maxRunning}`);
});

test('getSummary: kanban board and missing estimation field are errors', async () => {
  const kanban = fakeJira({ '/rest/agile/1.0/board/7/configuration': {}, '/rest/agile/1.0/board/7': { id: 7, name: 'K', type: 'kanban' } });
  const raw = { boardId: '7', columns: [{ name: 'A', statuses: ['1'] }] };
  assert.match((await getSummary(kanban.jira, raw)).error, /Kanban/);
  const noSp = fakeJira({ '/rest/agile/1.0/board/7/configuration': { estimation: { type: 'issueCount' } }, '/rest/agile/1.0/board/7': { id: 7, name: 'B', type: 'scrum' } });
  assert.match((await getSummary(noSp.jira, { ...raw, storyPoints: true })).error, /does not estimate/);
});

test('gadgetConfig reads Forge settings first, Connect as fallback, 404 = none', async () => {
  const connect = { board: { value: { id: 14, name: 'B' } }, columns: [{ column: 'c', statuses: [{ value: ['1'] }] }], recordsPerPage: 5 };
  const onlyConnect = fakeJira({ '/rest/api/3/dashboard/1/items/2/properties/configuration': { value: JSON.stringify(connect) } });
  assert.equal((await gadgetConfig(onlyConnect.jira, '1', '2')).raw.boardId, '14');
  const none = fakeJira({});
  assert.equal((await gadgetConfig(none.jira, '1', '2')).raw, null);
  assert.equal((await gadgetConfig(none.jira, undefined, '2')).raw, null);
});

test('boardStatuses: only statuses on the board columns, sorted', async () => {
  const { jira } = fakeJira({
    '/rest/agile/1.0/board/3/configuration': { columnConfig: { columns: [{ statuses: [{ id: '2' }, { id: '1' }] }] } },
    '/rest/api/3/status': [{ id: '1', name: 'Open', statusCategory: { key: 'new' } }, { id: '2', name: 'Done', statusCategory: { key: 'done' } }, { id: '3', name: 'X' }],
  });
  assert.deepEqual((await boardStatuses(jira, '3')).statuses.map((s) => s.name), ['Done', 'Open']);
  assert.deepEqual((await boardStatuses(jira, 'x')).statuses, []);
});
