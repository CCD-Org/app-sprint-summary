import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultColumns, formatCell, measureHint, normaliseConfig, orderSprints, sprintJql, summarise } from '../src/lib/summary.js';

test('config: defaults like the old gadget and validation', () => {
  const { config, errors } = normaliseConfig({ boardId: '12', columns: [{ name: 'OPEN', statuses: ['10009', 3] }] });
  assert.deepEqual(errors, []);
  assert.equal(config.closedSprints, 2);
  assert.equal(config.pageSize, 10);
  assert.equal(config.items, true);
  assert.equal(config.storyPoints, false);
  assert.equal(config.showTotal, true);
  assert.deepEqual(config.columns[0].statuses, ['10009', '3']);
  const bad = normaliseConfig({ boardId: 'x; drop', items: false, columns: [{ name: '', statuses: ['1'] }] });
  assert.ok(bad.errors.includes('Select a board.'));
  assert.ok(bad.errors.some((e) => e.startsWith('Column 1')));
  assert.ok(bad.errors.includes('Choose story points, items count or both.'));
  assert.equal(normaliseConfig({ boardId: 1, closedSprints: 99, pageSize: 0 }).config.closedSprints, 20);
});

test('default columns split by status category', () => {
  assert.deepEqual(defaultColumns([{ id: 1, category: 'new' }, { id: 3, category: 'indeterminate' }, { id: 7, category: 'done' }]),
    [{ name: 'OPEN', statuses: ['1', '3'] }, { name: 'DONE', statuses: ['7'] }]);
});

test('sprint order: last N closed (oldest first), active, future in board order', () => {
  const s = [
    { id: 1, state: 'closed', completeDate: '2026-10-01' }, { id: 2, state: 'closed', completeDate: '2026-11-01' },
    { id: 3, state: 'closed', completeDate: '2026-12-01' }, { id: 5, state: 'future' }, { id: 4, state: 'active', startDate: '2026-12-02' },
    { id: 6, state: 'future' },
  ];
  assert.deepEqual(orderSprints(s, 2).map((x) => x.id), [2, 3, 4, 5, 6]);
  assert.deepEqual(orderSprints(s, 0).map((x) => x.id), [4, 5, 6]);
});

test('summary per sprint: columns, total, not estimated', () => {
  const issues = [
    { fields: { status: { id: '10009' }, sp: 5 } }, { fields: { status: { id: '3' }, sp: 3 } },
    { fields: { status: { id: '10007' }, sp: null } }, { fields: { status: { id: '10007' }, sp: 2 } },
  ];
  const cols = [{ name: 'OPEN', statuses: ['10009', '3'] }, { name: 'DONE', statuses: ['10007'] }];
  const r = summarise(issues, cols, 'sp');
  assert.deepEqual(r.cells, [{ count: 2, points: 8 }, { count: 2, points: 2 }]);
  assert.deepEqual(r.total, { count: 4, points: 10 });
  assert.equal(r.notEstimated, 1);
  assert.equal(formatCell(r.total, { storyPoints: true, items: true }), '10 (4)');
  assert.equal(formatCell(r.cells[0], { storyPoints: false, items: true }), '(2)');
  assert.equal(measureHint({ storyPoints: true, items: false }), 'SP');
});

test('sprint JQL excludes sub-tasks and wraps the filter', () => {
  assert.equal(sprintJql(''), 'issuetype not in subTaskIssueTypes()');
  assert.equal(sprintJql('project = A OR labels = x'), 'issuetype not in subTaskIssueTypes() AND (project = A OR labels = x)');
  assert.equal(sprintJql('project = A ORDER BY Rank ASC', { sprintId: '12', boardFilterId: '10005' }),
    'sprint = 12 AND filter = 10005 AND issuetype not in subTaskIssueTypes() AND (project = A)');
});

test('licenseInactive: blocks only an explicitly inactive license', async () => {
  const { licenseInactive } = await import('../src/lib/summary.js');
  assert.equal(licenseInactive(undefined), false);
  assert.equal(licenseInactive(null), false);
  assert.equal(licenseInactive({}), false);
  assert.equal(licenseInactive({ active: true }), false);
  assert.equal(licenseInactive({ active: false }), true);
  assert.equal(licenseInactive({ isActive: false }), true);
  assert.equal(licenseInactive({ active: true, isActive: false }), false);
});
