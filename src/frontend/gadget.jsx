import React from 'react';
import ForgeReconciler from '@forge/react';
import { SummaryView } from './summary-view';
import { useGadgetConfig } from './use-gadget-config';

// FRG-30: classic dashboard gadget. Jira shows it in place of the Connect "Sprint Summary Gadget" (connectKeys) and it
// reads that gadget's saved settings; after the first save here the gadget uses its own copy (forgeConfig).
const App = () => <SummaryView raw={useGadgetConfig()} />;

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
