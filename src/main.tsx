import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/theme/fonts';
import './ui/theme/tokens.css';
import { App } from './app/App';
import { startSync } from './app/services';
import { requestPersistentStorage } from './data/db';

// Il service worker è registrato da UpdatePrompt (src/ui/components/UpdatePrompt.tsx).
void requestPersistentStorage();
startSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
