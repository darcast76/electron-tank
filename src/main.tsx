import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './ui/theme/fonts';
import './ui/theme/tokens.css';
import { App } from './app/App';
import { startSync } from './app/services';
import { requestPersistentStorage } from './data/db';

// Service worker: app utilizzabile offline (FR-012). L'avviso di aggiornamento arriva con T078.
registerSW({ immediate: true });
void requestPersistentStorage();
startSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
