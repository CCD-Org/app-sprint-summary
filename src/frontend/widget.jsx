import React, { useEffect, useState } from 'react';
import ForgeReconciler, { DynamicTable, Heading, Link, SectionMessage, Spinner, Stack, Text, useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { useWidgetConfig } from '@forge/hooks/dashboards';
import { formatCell, measureHint, normaliseConfig } from '../lib/summary';

const STATE = { closed: 'closed', active: 'active', future: 'future' };

// Widget for the new Jira dashboards: for a board, each sprint's progress in user-defined status columns.
const App = () => {
  const context = useProductContext();
  const { config: raw } = useWidgetConfig();
  const [data, setData] = useState(null);
  const key = JSON.stringify(raw || {});
  const { config, errors } = normaliseConfig(raw || {});
  useEffect(() => {
    if (!raw || errors.length) return;
    setData(null);
    invoke('getSummary', { config }).then(setData).catch((e) => setData({ error: String(e?.message || e) }));
  }, [key]);

  if (raw === undefined) return <Spinner label="Loading" />;
  if (errors.length) {
    return (
      <SectionMessage appearance="information" title="Set up the sprint summary">
        <Text>Edit this widget: select a board and define the status columns.</Text>
      </SectionMessage>
    );
  }
  if (!data) return <Spinner label="Loading sprints" />;
  if (data.error) return <SectionMessage appearance="error" title="Sprint summary"><Text>{data.error}</Text></SectionMessage>;

  const hint = measureHint(config);
  const head = {
    cells: [
      { key: 'sprint', content: 'Sprint' },
      ...config.columns.map((c, k) => ({ key: `c${k}`, content: `${c.name} ${hint}` })),
      ...(config.showTotal ? [{ key: 'total', content: `Total ${hint}` }] : []),
      ...(config.showNotEstimated ? [{ key: 'ne', content: 'Not estimated (CT)' }] : []),
    ],
  };
  const rows = data.rows.map((r) => ({
    key: r.id,
    cells: [
      { key: 'sprint', content: `${r.name} (${STATE[r.state] || r.state})` },
      ...r.cells.map((c, k) => ({ key: `c${k}`, content: formatCell(c, config) })),
      ...(config.showTotal ? [{ key: 'total', content: formatCell(r.total, config) }] : []),
      ...(config.showNotEstimated ? [{ key: 'ne', content: String(r.notEstimated) }] : []),
    ],
  }));
  const boardUrl = `${context?.siteUrl || ''}/secure/RapidBoard.jspa?rapidView=${data.board.id}`;
  return (
    <Stack space="space.150">
      <Heading size="small"><Link href={boardUrl} openNewTab>{data.board.name}</Link></Heading>
      <DynamicTable head={head} rows={rows} rowsPerPage={config.pageSize} emptyView="This board has no sprints." />
      {(data.truncated || (config.storyPoints && data.estimation)) && (
        <Text size="small" color="color.text.subtlest">
          {[config.storyPoints && data.estimation ? `SP = ${data.estimation}, CT = issue count; sub-tasks not counted.` : '',
            data.truncated ? 'Not all issues were loaded.' : ''].filter(Boolean).join(' ')}
        </Text>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
