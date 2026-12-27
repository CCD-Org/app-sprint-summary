import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Checkbox, Inline, Label, Select, Spinner, Stack, Text, Textfield, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { useWidgetConfig } from '@forge/hooks/dashboards';
import { widgetEdit } from '@forge/dashboards-bridge';
import { LIMITS, defaultColumns, normaliseConfig } from '../lib/summary';

// The dashboard owns the Save button: store the normalised configuration, refuse to save an invalid one.
widgetEdit.onProductSave(async (raw) => {
  const { config, errors } = normaliseConfig(raw || {});
  if (errors.length) throw new Error(errors.join(' '));
  return config;
});
widgetEdit.onSaveError(() => {});

const NAME = xcss({ width: '140px' });
const STATUSES = xcss({ minWidth: '260px', flexGrow: 1 });
const NUMBER = xcss({ width: '120px' });
const call = (name, payload) => invoke(name, payload).catch((e) => ({ error: String(e?.message || e) }));
const values = (sel) => (Array.isArray(sel) ? sel : sel ? [sel] : []).map((o) => o.value);

const App = () => {
  const { config: raw, updateConfig } = useWidgetConfig();
  const [boards, setBoards] = useState([]);
  const [filters, setFilters] = useState([]);
  const [statuses, setStatuses] = useState(null);
  const [error, setError] = useState(null);
  const cfg = raw || {};
  const { config, errors } = normaliseConfig(cfg);
  const set = (patch) => updateConfig({ ...cfg, ...patch });

  useEffect(() => {
    call('searchBoards', { query: '' }).then((r) => (r.error ? setError(r.error) : setBoards(r.boards)));
    call('searchFilters', { query: '' }).then((r) => r.filters && setFilters(r.filters));
  }, []);
  useEffect(() => {
    if (!config.boardId) { setStatuses([]); return; }
    setStatuses(null);
    call('boardStatuses', { boardId: config.boardId }).then((r) => {
      const list = r.statuses || [];
      setStatuses(list);
      if (!(cfg.columns || []).length && list.length) set({ columns: defaultColumns(list) });
    });
  }, [config.boardId]);

  if (raw === undefined) return <Spinner label="Loading" />;
  const bOpts = [...boards, ...(config.boardId ? [{ id: config.boardId, name: config.boardName || config.boardId }] : [])]
    .filter((b, i, a) => a.findIndex((x) => x.id === b.id) === i).map((b) => ({ value: b.id, label: b.name }));
  const fOpts = [...filters, ...(config.filterId ? [{ id: config.filterId, name: config.filterName || config.filterId }] : [])]
    .filter((f, i, a) => a.findIndex((x) => x.id === f.id) === i).map((f) => ({ value: f.id, label: f.name }));
  const sOpts = (statuses || []).map((s) => ({ value: s.id, label: s.name }));
  const columns = cfg.columns || [];
  const setColumn = (k, patch) => set({ columns: columns.map((c, i) => (i === k ? { ...c, ...patch } : c)) });

  return (
    <Stack space="space.200">
      {error && <Text color="color.text.danger">{error}</Text>}
      <Stack space="space.050">
        <Label labelFor="ss-board">Select board</Label>
        <Select inputId="ss-board" options={bOpts} value={bOpts.find((o) => o.value === config.boardId) || null}
          onInputChange={(q) => { call('searchBoards', { query: q || '' }).then((r) => r.boards && setBoards(r.boards)); }}
          onChange={(o) => set({ boardId: o?.value || '', boardName: o?.label || '', columns: [] })} />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="ss-filter">Narrow results with filter</Label>
        <Select inputId="ss-filter" isClearable options={fOpts} value={fOpts.find((o) => o.value === config.filterId) || null}
          onInputChange={(q) => { call('searchFilters', { query: q || '' }).then((r) => r.filters && setFilters(r.filters)); }}
          onChange={(o) => set({ filterId: o?.value || '', filterName: o?.label || '' })} />
      </Stack>
      <Stack space="space.050">
        <Checkbox label="Show 'Total' column" isChecked={config.showTotal} onChange={(e) => set({ showTotal: e.target.checked })} />
        <Checkbox label="Show 'Not estimated' column" isChecked={config.showNotEstimated} onChange={(e) => set({ showNotEstimated: e.target.checked })} />
      </Stack>
      <Stack space="space.100">
        <Label labelFor="ss-col-0">Columns definitions</Label>
        {statuses === null && config.boardId && <Spinner size="small" label="Loading statuses" />}
        {columns.map((c, k) => (
          <Inline key={`col${k}`} space="space.100" alignBlock="center">
            <Box xcss={NAME}>
              <Textfield id={`ss-col-${k}`} placeholder="Column" value={c.name || ''} onChange={(e) => setColumn(k, { name: e.target.value })} />
            </Box>
            <Box xcss={STATUSES}>
              <Select isMulti placeholder="Statuses to aggregate" options={sOpts}
                value={sOpts.filter((o) => (c.statuses || []).includes(o.value))}
                onChange={(sel) => setColumn(k, { statuses: values(sel) })} />
            </Box>
            <Button appearance="subtle" iconBefore="trash" onClick={() => set({ columns: columns.filter((_, i) => i !== k) })}>Remove</Button>
          </Inline>
        ))}
        {columns.length < LIMITS.columns && (
          <Inline><Button appearance="subtle" iconBefore="add" onClick={() => set({ columns: [...columns, { name: '', statuses: [] }] })}>Add column</Button></Inline>
        )}
      </Stack>
      <Stack space="space.050">
        <Label labelFor="ss-closed">Number of closed sprints</Label>
        <Box xcss={NUMBER}>
          <Textfield id="ss-closed" type="number" value={String(config.closedSprints)} onChange={(e) => set({ closedSprints: e.target.value })} />
        </Box>
      </Stack>
      <Stack space="space.050">
        <Checkbox label="Story points count" isChecked={config.storyPoints} onChange={(e) => set({ storyPoints: e.target.checked })} />
        <Checkbox label="Items count" isChecked={config.items} onChange={(e) => set({ items: e.target.checked })} />
      </Stack>
      <Stack space="space.050">
        <Label labelFor="ss-page">Number of records per page</Label>
        <Box xcss={NUMBER}>
          <Textfield id="ss-page" type="number" value={String(config.pageSize)} onChange={(e) => set({ pageSize: e.target.value })} />
        </Box>
      </Stack>
      {errors.length > 0 && <Text size="small" color="color.text.subtle">{errors.join(' ')}</Text>}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
