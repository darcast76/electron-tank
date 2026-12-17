import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useSettings } from '../ui/hooks/useData';

const THEME_COLORS = { light: '#F3F4EF', dark: '#0A0C0A' } as const;

const DarkContext = createContext(false);

/** true se è attivo il tema scuro (risolto da Settings.theme e dal sistema). */
export const useIsDark = () => useContext(DarkContext);

function useSystemDark(): boolean {
  const query = '(prefers-color-scheme: dark)';
  const [dark, setDark] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const fn = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  return dark;
}

/** Applica il tema Sistema / Chiaro / Scuro (data-model.md Settings.theme) a <html>. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { theme } = useSettings();
  const systemDark = useSystemDark();
  const dark = theme === 'dark' || (theme === 'system' && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    const color = dark ? THEME_COLORS.dark : THEME_COLORS.light;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      m.removeAttribute('media');
      m.setAttribute('content', color);
    });
  }, [dark]);

  return <DarkContext.Provider value={dark}>{children}</DarkContext.Provider>;
}
