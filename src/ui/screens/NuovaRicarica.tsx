import { useNavigate, useSearchParams } from 'react-router';
import { formatShortDate } from '../../domain/units';
import { ScreenHeader } from '../components/ScreenHeader';
import { ChargeForm } from './ChargeForm';

export function NuovaRicarica() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const history = params.get('storico') === '1';
  const now = new Date();
  const time = now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 pt-6">
      <ScreenHeader
        title={history ? 'Ricarica storica' : 'Nuova ricarica'}
        subtitle={
          history
            ? 'Prima del punto zero: senza odometro né livello'
            : `Oggi, ${formatShortDate(now.toISOString())} · ${time}`
        }
        backTo={history ? (params.get('da') ?? '/onboarding') : '/'}
      />
      <ChargeForm
        kind={history ? 'history' : 'live'}
        onSaved={() => navigate(history ? '/ricariche' : '/', { replace: true })}
      />
    </main>
  );
}
