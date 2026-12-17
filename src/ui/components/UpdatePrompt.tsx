import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from './Button';

/**
 * Registra il service worker (funzionamento offline, FR-012) e, quando c'è una versione nuova,
 * chiede all'utente di aggiornare invece di cambiare versione a metà di un inserimento (research R3).
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true });

  if (!needRefresh) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[96px] z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[18px] border border-border bg-surface px-4 py-3 shadow-lg"
      style={{ width: 'calc(100% - 40px)' }}
    >
      <span className="text-sm font-semibold">Nuova versione disponibile</span>
      <span className="flex gap-2">
        <Button variant="ghost" onClick={() => setNeedRefresh(false)}>
          Dopo
        </Button>
        <Button onClick={() => void updateServiceWorker(true)}>Aggiorna</Button>
      </span>
    </div>
  );
}
