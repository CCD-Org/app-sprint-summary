import React from 'react';
import ForgeReconciler, { useProductContext } from '@forge/react';
import { savedConfig } from '../lib/summary';
import { SummaryView } from './summary-view';

// FRG-30: classic dashboard gadget. Jira shows it in place of the Connect "Sprint Summary Gadget" (connectKeys) and it
// reads that gadget's saved settings; after the first save here the gadget uses its own copy (forgeConfig).
const App = () => {
  const context = useProductContext();
  if (!context) return <SummaryView raw={undefined} />;
  return <SummaryView raw={savedConfig(context.extensionContext?.gadgetConfiguration) || {}} />;
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
