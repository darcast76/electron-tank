import { Navigate, Route, Routes, useLocation } from 'react-router';
import { BottomNav } from '../ui/components/BottomNav';
import { Home } from '../ui/screens/Home';
import { Impostazioni } from '../ui/screens/Impostazioni';
import { InArrivo } from '../ui/screens/InArrivo';
import { ModificaRicarica } from '../ui/screens/ModificaRicarica';
import { NuovaRicarica } from '../ui/screens/NuovaRicarica';
import { Ricariche } from '../ui/screens/Ricariche';

const WITH_NAV = new Set(['/', '/ricariche', '/statistiche', '/grafici']);

export function AppRoutes() {
  const { pathname } = useLocation();
  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/nuova" element={<NuovaRicarica />} />
        <Route path="/ricariche" element={<Ricariche />} />
        <Route path="/ricariche/:id" element={<ModificaRicarica />} />
        <Route path="/impostazioni" element={<Impostazioni />} />
        <Route
          path="/statistiche"
          element={<InArrivo title="Statistiche" story="User Story 2" />}
        />
        <Route path="/grafici" element={<InArrivo title="Grafici" story="User Story 5" />} />
        <Route
          path="/onboarding"
          element={<InArrivo title="Configurazione" story="User Story 3" />}
        />
        <Route
          path="/import/wallbox"
          element={<InArrivo title="Import CSV wallbox" story="User Story 6" />}
        />
        <Route
          path="/import/storico"
          element={<InArrivo title="Import storico" story="User Story 3" />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {WITH_NAV.has(pathname) && <BottomNav />}
    </>
  );
}
