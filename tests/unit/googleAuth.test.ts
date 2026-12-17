import { describe, expect, it, vi } from 'vitest';
import { AuthRequiredError, createGoogleAuth, DRIVE_FILE_SCOPE } from '../../src/sync/googleAuth';

type Cb = (r: { access_token?: string; expires_in?: number; error?: string }) => void;

function fakeGis(reply: (prompt: string | undefined) => Parameters<Cb>[0] | 'popup_failed') {
  const calls: { prompt?: string; scope: string }[] = [];
  const oauth2 = {
    initTokenClient: (cfg: {
      scope: string;
      callback: Cb;
      error_callback?: (e: { type?: string }) => void;
    }) => ({
      requestAccessToken: (o?: { prompt?: string }) => {
        calls.push({ prompt: o?.prompt, scope: cfg.scope });
        const r = reply(o?.prompt);
        if (r === 'popup_failed') cfg.error_callback?.({ type: 'popup_failed_to_open' });
        else cfg.callback(r);
      },
    }),
  };
  return { calls, load: vi.fn(async () => oauth2) };
}

describe('autenticazione Google (research R5)', () => {
  it('chiede il token con lo scope drive.file e lo riusa finché è valido', async () => {
    let t = 0;
    const gis = fakeGis(() => ({ access_token: 'A', expires_in: 3600 }));
    const auth = createGoogleAuth({ clientId: 'id', loadScript: gis.load, now: () => t });
    expect(auth.hasToken()).toBe(false);
    await expect(auth.getToken({ interactive: true })).resolves.toBe('A');
    await expect(auth.getToken()).resolves.toBe('A');
    expect(gis.calls).toEqual([{ prompt: '', scope: DRIVE_FILE_SCOPE }]);
    expect(auth.hasToken()).toBe(true);

    t = 3600 * 1000; // scaduto (margine di un minuto)
    await auth.getToken();
    expect(gis.calls[1]?.prompt).toBe('none');
  });

  it('invalidate e forceRefresh chiedono un nuovo token', async () => {
    const gis = fakeGis(() => ({ access_token: 'B', expires_in: 3600 }));
    const auth = createGoogleAuth({ clientId: 'id', loadScript: gis.load, now: () => 0 });
    await auth.getToken();
    auth.invalidate();
    expect(auth.hasToken()).toBe(false);
    await auth.getToken();
    await auth.getToken({ forceRefresh: true });
    expect(gis.calls).toHaveLength(3);
  });

  it('richieste concorrenti condividono la stessa attesa', async () => {
    const gis = fakeGis(() => ({ access_token: 'C', expires_in: 3600 }));
    const auth = createGoogleAuth({ clientId: 'id', loadScript: gis.load, now: () => 0 });
    await Promise.all([auth.getToken(), auth.getToken()]);
    expect(gis.calls).toHaveLength(1);
  });

  it('errori → AuthRequiredError', async () => {
    const denied = createGoogleAuth({
      clientId: 'id',
      loadScript: fakeGis(() => ({ error: 'access_denied' })).load,
    });
    await expect(denied.getToken()).rejects.toBeInstanceOf(AuthRequiredError);
    const popup = createGoogleAuth({
      clientId: 'id',
      loadScript: fakeGis(() => 'popup_failed').load,
    });
    await expect(popup.getToken()).rejects.toThrow('popup_failed_to_open');
    const noId = createGoogleAuth({
      clientId: '',
      loadScript: fakeGis(() => ({ access_token: 'x' })).load,
    });
    await expect(noId.getToken()).rejects.toThrow('client ID non configurato');
  });

  it('carica lo script GIS se non è già presente', async () => {
    const auth = createGoogleAuth({ clientId: 'id' });
    const p = auth.getToken({ interactive: true });
    const script = document.head.querySelector<HTMLScriptElement>(
      'script[src*="accounts.google.com/gsi/client"]',
    );
    expect(script).not.toBeNull();
    window.google = {
      accounts: {
        oauth2: {
          initTokenClient: (cfg) => ({
            requestAccessToken: () => cfg.callback({ access_token: 'D', expires_in: 3600 }),
          }),
        },
      },
    };
    script!.onload?.(new Event('load'));
    await expect(p).resolves.toBe('D');
    delete window.google;
  });
});

describe('richieste concorrenti silenziose e interattive', () => {
  it('il tocco dell’utente non riusa una richiesta silenziosa in corso', async () => {
    const prompts: (string | undefined)[] = [];
    const callbacks: ((r: { access_token?: string; error?: string }) => void)[] = [];
    const oauth2 = {
      initTokenClient: (cfg: {
        callback: (r: { access_token?: string; error?: string }) => void;
      }) => ({
        requestAccessToken: (o?: { prompt?: string }) => {
          prompts.push(o?.prompt);
          callbacks.push(cfg.callback);
        },
      }),
    };
    const auth = createGoogleAuth({ clientId: 'id', loadScript: async () => oauth2, now: () => 0 });
    const silent = auth.getToken();
    const interactive = auth.getToken({ interactive: true, forceRefresh: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(prompts).toEqual(['none', '']);
    callbacks[0]!({ error: 'consent_required' });
    callbacks[1]!({ access_token: 'T' });
    await expect(silent).rejects.toBeInstanceOf(AuthRequiredError);
    await expect(interactive).resolves.toBe('T');
    await expect(auth.getToken()).resolves.toBe('T');
  });
});
