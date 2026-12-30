import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromConnectConfig, normaliseConfig } from '../src/lib/summary.js';

// Ksztalt jak zapisany przez gadzet Connect pl.hobly.at.onepager (wlasciwosc `configuration`, POC, dashboard 10002).
const CONNECT = {
  board: { label: 'SSG board', value: { id: 14, name: 'SSG board', type: 'scrum', location: { projectKey: 'CCD' } } },
  filter: { label: 'Filter for SSG board', value: { id: '10010', name: 'Filter for SSG board' } },
  showTotal: false, showNotEstimated: false, storyPoints: true, itemsCount: true, autoUpdate: true,
  columns: [
    { id: '1798620400132', column: 'test', statuses: [{ label: 'Open', value: ['1'] }, { label: 'In Progress', value: ['3'] }, { label: 'Done', value: ['10007'] }] },
    { id: '2', column: 'Done', statuses: [{ label: 'Closed', value: ['6'] }, { label: 'Closed', value: ['6'] }] },
  ],
  statuses: [{ label: 'Open', value: ['1'] }],
  recordsPerPage: 5,
  closedSprints: 2,
};

test('connect config -> widget config: every setting carried over', () => {
  const { config, errors } = normaliseConfig(fromConnectConfig(CONNECT));
  assert.deepEqual(errors, []);
  assert.deepEqual(config, {
    boardId: '14', boardName: 'SSG board', filterId: '10010', filterName: 'Filter for SSG board',
    columns: [{ name: 'test', statuses: ['1', '3', '10007'] }, { name: 'Done', statuses: ['6'] }],
    showTotal: false, showNotEstimated: false, closedSprints: 2, storyPoints: true, items: true, pageSize: 5,
  });
});

test('connect config: missing or partial -> defaults and validation errors, no crash', () => {
  const empty = normaliseConfig(fromConnectConfig(undefined));
  assert.deepEqual(empty.errors, ['Select a board.']);
  assert.equal(empty.config.items, true);
  const noFilter = normaliseConfig(fromConnectConfig({ board: { value: { id: 7 } }, filter: null, itemsCount: false, storyPoints: false }));
  assert.equal(noFilter.config.filterId, '');
  assert.ok(noFilter.errors.includes('Choose story points, items count or both.'));
});

test('saved config: Forge save wins, Connect config as fallback, JSON strings parsed, nothing -> null', async () => {
  const { savedConfig } = await import('../src/lib/summary.js');
  const forge = { boardId: '9', columns: [{ name: 'A', statuses: ['1'] }] };
  assert.deepEqual(savedConfig({ forgeConfig: forge, configuration: CONNECT }), forge);
  assert.equal(savedConfig({ configuration: CONNECT }).boardId, '14');
  assert.equal(savedConfig({ configuration: JSON.stringify(CONNECT) }).pageSize, 5);   // migracja: JSON jako tekst
  assert.deepEqual(savedConfig({ forgeConfig: JSON.stringify(forge) }), forge);
  assert.equal(savedConfig({ forgeConfig: 'not json', configuration: '' }), null);
  assert.equal(savedConfig(undefined), null);
  assert.equal(savedConfig({ other: 'x' }), null);
});

test('saved config: gadgetConfiguration as a preference list [{ name, value }]', async () => {
  const { savedConfig } = await import('../src/lib/summary.js');
  assert.equal(savedConfig([{ name: 'configuration', value: JSON.stringify(CONNECT) }]).boardId, '14');
  assert.equal(savedConfig([{ name: 'other', value: 'x' }, null]), null);
  assert.equal(savedConfig([]), null);
});

test('migration: any input shape -> READY, settings from properties (JSON text) or gadgetConfiguration', async () => {
  const { migrateGadget, shapeOf } = await import('../src/lib/summary.js');
  const props = { configuration: JSON.stringify(CONNECT), isConfigured: 'true' };
  const direct = migrateGadget({ source: { dashboardItem: { properties: props } }, dryRun: true });
  assert.equal(direct.status, 'READY');
  assert.equal(direct.result.boardId, '14');
  assert.equal(migrateGadget({ payload: { source: { dashboardItem: { properties: props } } } }).result.pageSize, 5);
  assert.equal(migrateGadget({ source: { gadget: { gadgetConfiguration: [{ name: 'configuration', value: JSON.stringify(CONNECT) }] } } }).result.boardId, '14');
  for (const bad of [null, undefined, {}, 'x', { source: null }, { source: { dashboardItem: { properties: null } } }]) {
    assert.deepEqual(migrateGadget(bad), { status: 'READY', result: {} });
  }
  assert.deepEqual(shapeOf({ source: { dashboardItem: { properties: { configuration: 'secret' } } }, dryRun: true }),
    { source: { dashboardItem: { properties: 'object' } }, dryRun: 'boolean' });
});
