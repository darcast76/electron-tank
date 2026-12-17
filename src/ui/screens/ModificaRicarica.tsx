import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { db } from '../../data/db';
import { deleteCharge } from '../../data/repositories';
import { formatShortDate } from '../../domain/units';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ScreenHeader } from '../components/ScreenHeader';
import { TrashIcon } from '../components/icons';
import { ChargeForm } from './ChargeForm';

/** Modifica ed eliminazione di una ricarica (FR-007). */
export function ModificaRicarica() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const charge = useLiveQuery(() => db.charges.get(id), [id], null);
  const [askDelete, setAskDelete] = useState(false);

  if (charge === null) return null; // caricamento
  if (!charge) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-5 pt-6">
        <ScreenHeader title="Ricarica" backTo="/ricariche" />
        <Card tone="dashed" className="text-sm text-muted">
          Ricarica non trovata.
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 pt-6">
      <ScreenHeader
        title="Modifica ricarica"
        subtitle={formatShortDate(charge.at)}
        backTo="/ricariche"
        right={
          <Button variant="danger" aria-label="Elimina ricarica" onClick={() => setAskDelete(true)}>
            <TrashIcon size={18} />
          </Button>
        }
      />
      <ChargeForm
        key={charge.id}
        initial={charge}
        onSaved={() => navigate('/ricariche', { replace: true })}
      />
      <ConfirmDialog
        open={askDelete}
        title="Eliminare la ricarica?"
        confirmLabel="Elimina"
        danger
        onCancel={() => setAskDelete(false)}
        onConfirm={async () => {
          await deleteCharge(charge.id);
          navigate('/ricariche', { replace: true });
        }}
      >
        La ricarica viene tolta dall'app e dal foglio Google al prossimo invio.
      </ConfirmDialog>
    </main>
  );
}
