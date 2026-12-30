import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Inline, SectionMessage, Spinner, Stack, Text, useProductContext } from '@forge/react';
import { view } from '@forge/bridge';
import { FORGE_CONFIG_KEY, normaliseConfig, savedConfig } from '../lib/summary';
import { ConfigForm } from './config-form';

// FRG-30: classic gadget settings. Starts from the saved settings (Forge, else the Connect gadget's) and saves under
// forgeConfig - the Connect 'configuration' property is left as it was.
const App = () => {
  const context = useProductContext();
  const [raw, setRaw] = useState(undefined);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (context && raw === undefined) setRaw(savedConfig(context.extensionContext?.gadgetConfiguration) || {});
  }, [context]);

  if (raw === undefined) return <Spinner label="Loading" />;
  const save = async () => {
    const { config, errors } = normaliseConfig(raw);
    if (errors.length) { setError(errors.join(' ')); return; }
    setError(null);
    setSaving(true);
    try {
      await view.submit({ [FORGE_CONFIG_KEY]: config });
    } catch (e) {
      setError(String(e?.message || e));
      setSaving(false);
    }
  };
  return (
    <Stack space="space.200">
      <ConfigForm raw={raw} onChange={setRaw} />
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <Inline space="space.100">
        <Button appearance="primary" onClick={save} isDisabled={saving}>Save</Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
