import React from 'react';
import ForgeReconciler from '@forge/react';
import { useWidgetConfig } from '@forge/hooks/dashboards';
import { SummaryView } from './summary-view';

// Widget for the new Jira dashboards: for a board, each sprint's progress in user-defined status columns.
const App = () => {
  const { config } = useWidgetConfig();
  return <SummaryView raw={config} />;
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
