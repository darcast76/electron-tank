import { onLocalChange } from '../data/changes';
import { createGoogleAuth } from '../sync/googleAuth';
import { createHttpClient } from '../sync/http';
import { linkGoogle } from '../sync/link';
import { createSyncEngine } from '../sync/syncEngine';
import { GOOGLE_CLIENT_ID } from './env';

/** Composizione dei servizi dell'app (unica istanza per pagina). */
export const auth = createGoogleAuth({ clientId: GOOGLE_CLIENT_ID });
export const http = createHttpClient({ auth });
export const syncEngine = createSyncEngine({ http, auth });

let started = false;

/** Attivatori del ciclo di sync (contracts/sync-protocol.md, "Attivazione del ciclo"). */
export function startSync(): void {
  if (started) return;
  started = true;
  const run = () => void syncEngine.run();
  onLocalChange(run);
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') run();
  });
  run();
}

/** Collega l'account Google (richiede il tocco dell'utente per il consenso). */
export async function connectGoogle() {
  const result = await linkGoogle({ http, auth });
  void syncEngine.run();
  return result;
}
