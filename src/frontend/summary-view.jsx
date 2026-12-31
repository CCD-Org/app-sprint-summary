import React, { useEffect, useState } from 'react';
import { DynamicTable, Heading, Link, SectionMessage, Spinner, Stack, Text, useProductContext } from '@forge/react';
import { getSummary } from '../lib/jira-data';
import { jira } from './jira';
import { formatCell, licenseInactive, measureHint, normaliseConfig } from '../lib/summary';

const STATE = { closed: 'closed', active: 'active', future: 'future' };

// Sprint summary view - shared by the widget (new dashboards) and the classic gadget (FRG-30).
// raw = saved configuration (undefined while loading).
export const SummaryView = ({ raw }) => {
  const context = useProductContext();
  const [data, setData] = useState(null);
  const key = JSON.stringify(raw || {});
  const { config, errors } = normaliseConfig(raw || {});
  const unlicensed = licenseInactive(context?.license);   // FRG-41
  useEffect(() => {
    if (!raw || errors.length || unlicensed) return undefined;
    setData(null);
    let live = true;
    getSummary(jira, config).then((r) => live && setData(r));
    return () => { live = false; };
  }, [key]);

  if (unlicensed) {
    return (
      <SectionMessage appearance="warning" title="Sprint summary license is inactive">
        <Text>Ask your Jira administrator to check the Sprint Summary Gadget subscription in Apps - Manage apps.</Text>
      </SectionMessage>
    );
  }
  if (raw === undefined) return <Spinner label="Loading" />;
  if (errors.length) {
    return (
      <SectionMessage appearance="information" title="Set up the sprint summary">
        <Text>Open the settings: select a board and define the status columns.</Text>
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

