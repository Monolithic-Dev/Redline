import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import { SettingsPage } from './SettingsPage';
import './styles.css';

function readSearchTheme(): 'light' | 'dark' | null {
  const params = new URLSearchParams(window.location.search);
  const t = params.get('theme');
  return t === 'dark' || t === 'light' ? t : null;
}

function App() {
  const [projectKey, setProjectKey] = useState('SW');
  const [colorMode, setColorMode] = useState<'light' | 'dark'>(readSearchTheme() ?? 'light');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-color-mode', colorMode);
  }, [colorMode]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const ctx = (await view.getContext()) as {
          extension?: { project?: { key?: string } };
          theme?: { colorMode?: 'light' | 'dark' };
        };
        if (!active) return;
        setProjectKey(ctx.extension?.project?.key ?? 'SW');
        setColorMode(readSearchTheme() ?? ctx.theme?.colorMode ?? 'light');
        setReady(true);
      } catch {
        if (!active) return;
        setReady(true);
      }
    })();

    const themeApi = view.theme as { enable?: () => void };
    try {
      themeApi?.enable?.();
    } catch {
      // Theme observer optional in mock mode
    }

    return () => {
      active = false;
    };
  }, []);

  if (!ready) return null;
  return <SettingsPage projectKey={projectKey} />;
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
