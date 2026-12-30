import React from 'react';
import ForgeReconciler from '@forge/react';
import { useWidgetConfig } from '@forge/hooks/dashboards';
import { widgetEdit } from '@forge/dashboards-bridge';
import { normaliseConfig } from '../lib/summary';
import { ConfigForm } from './config-form';

// The dashboard owns the Save button: store the normalised configuration, refuse to save an invalid one.
widgetEdit.onProductSave(async (raw) => {
  const { config, errors } = normaliseConfig(raw || {});
  if (errors.length) throw new Error(errors.join(' '));
  return config;
});
widgetEdit.onSaveError(() => {});

const App = () => {
  const { config, updateConfig } = useWidgetConfig();
  return <ConfigForm raw={config} onChange={updateConfig} />;
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
