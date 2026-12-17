import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { db } from '../data/db';
import { BottomNav } from '../ui/components/BottomNav';
import { Home } from '../ui/screens/Home';
import { Impostazioni } from '../ui/screens/Impostazioni';
import { InArrivo } from '../ui/screens/InArrivo';
import { ModificaRicarica } from '../ui/screens/ModificaRicarica';
import { NuovaRicarica } from '../ui/screens/NuovaRicarica';
import { Ricariche } from '../ui/screens/Ricariche';
import { Statistiche } from '../ui/screens/Statistiche';
import { Grafici } from '../ui/screens/Grafici';
import { Onboarding } from '../ui/screens/Onboarding';
import { ImportStorico } from '../ui/screens/ImportStorico';

const WITH_NAV = new Set(['/', '/ricariche', '/statistiche', '/grafici']);

export function AppRoutes() {
  const { pathname } = useLocation();
  // Primo avvio: nessuna impostazione salvata, nessuna ricarica, nessun punto zero.
  const firstRun = useLiveQuery(
    async () =>
      (await db.settings.count()) === 0 &&
      (await db.charges.count()) === 0 &&
      (await db.baseline.count()) === 0,
    [],
  );
  // Il primo avvio si valuta una volta sola all'apertura, e il reindirizzamento si fa solo finché la
  // configurazione non è stata mostrata: dopo "Salta" o "Completa" la query potrebbe non essere
  // ancora aggiornata e riporterebbe indietro (stato derivato durante il render, senza effect).
  const [initialFirstRun, setInitialFirstRun] = useState<boolean | undefined>(undefined);
  const [onboardingSeen, setOnboardingSeen] = useState(false);
  if (initialFirstRun === undefined && firstRun !== undefined) setInitialFirstRun(firstRun);
  if (pathname === '/onboarding' && !onboardingSeen) setOnboardingSeen(true);
  if (initialFirstRun && !onboardingSeen && pathname === '/')
    return <Navigate to="/onboarding" replace />;
  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/nuova" element={<NuovaRicarica />} />
        <Route path="/ricariche" element={<Ricariche />} />
        <Route path="/ricariche/:id" element={<ModificaRicarica />} />
        <Route path="/impostazioni" element={<Impostazioni />} />
        <Route path="/statistiche" element={<Statistiche />} />
        <Route path="/grafici" element={<Grafici />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route
          path="/import/wallbox"
          element={<InArrivo title="Import CSV wallbox" story="User Story 6" />}
        />
        <Route path="/import/storico" element={<ImportStorico />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {WITH_NAV.has(pathname) && <BottomNav />}
    </>
  );
}
