import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';

/** Schermata segnaposto per le funzioni delle prossime user story. */
export function InArrivo({ title, story }: { title: string; story: string }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 pb-32 pt-6">
      <ScreenHeader title={title} backTo="/" />
      <Card tone="dashed" className="text-sm text-muted">
        Questa sezione arriva con la {story}. Intanto puoi registrare le ricariche: i dati raccolti
        verranno usati appena sarà pronta.
      </Card>
    </main>
  );
}
