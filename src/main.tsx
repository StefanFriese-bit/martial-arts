import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import { startSyncLoop } from './store';
import './styles.css';

render(<App />, document.getElementById('app')!);
startSyncLoop();
if ('serviceWorker' in navigator && !import.meta.env.DEV)
  registerSW({
    immediate: true,
    // Look for a new version whenever the app is opened or brought back to the front, and every 30 minutes;
    // a new version takes over and the page reloads by itself (autoUpdate).
    onRegisteredSW(_url, r) {
      if (!r) return;
      const check = () => void r.update().catch(() => undefined);
      setInterval(check, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
      window.addEventListener('focus', check);
    },
  });
