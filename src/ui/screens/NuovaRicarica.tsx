import { useNavigate } from 'react-router';
import { formatShortDate } from '../../domain/units';
import { ScreenHeader } from '../components/ScreenHeader';
import { ChargeForm } from './ChargeForm';

export function NuovaRicarica() {
  const navigate = useNavigate();
  const now = new Date();
  const time = now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 pt-6">
      <ScreenHeader
        title="Nuova ricarica"
        subtitle={`Oggi, ${formatShortDate(now.toISOString())} · ${time}`}
        backTo="/"
      />
      <ChargeForm onSaved={() => navigate('/', { replace: true })} />
    </main>
  );
}
