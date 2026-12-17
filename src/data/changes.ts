/**
 * Notifica "ci sono modifiche da sincronizzare". I repository la chiamano dopo ogni scrittura;
 * l'app la collega al motore di sync (così data/ non dipende da sync/).
 */
type Listener = () => void;
const listeners = new Set<Listener>();

export function onLocalChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notifyLocalChange(): void {
  for (const fn of listeners) fn();
}
