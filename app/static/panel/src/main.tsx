import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import { IssuePanel } from './routes/IssuePanel';
import { Home } from './routes/Home';
import './styles.css';

interface ContextState {
  ready: boolean;
  moduleKey: string;
  issueKey: string;
  colorMode: 'light' | 'dark';
}

function readSearchTheme(): 'light' | 'dark' | null {
  const params = new URLSearchParams(window.location.search);
  const t = params.get('theme');
  return t === 'dark' || t === 'light' ? t : null;
}

function App() {
  const [ctx, setCtx] = useState<ContextState>({
    ready: false,
    moduleKey: 'redline-panel',
    issueKey: 'DEMO-1',
    colorMode: readSearchTheme() ?? 'light',
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-color-mode', ctx.colorMode);
  }, [ctx.colorMode]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const forgeCtx = (await view.getContext()) as {
          moduleKey?: string;
          extension?: { issue?: { key?: string } };
          theme?: { colorMode?: 'light' | 'dark' };
        };
        if (!active) return;
        const themeMode = readSearchTheme() ?? forgeCtx.theme?.colorMode ?? 'light';
        setCtx({
          ready: true,
          moduleKey: forgeCtx.moduleKey ?? 'redline-panel',
          issueKey: forgeCtx.extension?.issue?.key ?? 'DEMO-1',
          colorMode: themeMode,
        });
      } catch {
        if (!active) return;
        setCtx((prev) => ({ ...prev, ready: true }));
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

  if (!ctx.ready) {
    return null;
  }

  if (ctx.moduleKey === 'redline-home') {
    return <Home />;
  }

  return <IssuePanel issueKey={ctx.issueKey} />;
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
