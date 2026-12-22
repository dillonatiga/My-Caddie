import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App';
import { applyTheme } from './services/settings';
import { requestPersistence } from './db/db';
import './ui/styles.css';

applyTheme();
render(<App />, document.getElementById('app')!);

// Saves the app on the phone so it opens with no signal, and picks up new versions automatically.
registerSW({ immediate: true });
requestPersistence();
