import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/instrument-sans';
import { App } from './app';
import { startSyncLoop } from './store';
import './styles.css';

render(<App />, document.getElementById('app')!);
startSyncLoop();
if ('serviceWorker' in navigator && !import.meta.env.DEV) registerSW({ immediate: true });
