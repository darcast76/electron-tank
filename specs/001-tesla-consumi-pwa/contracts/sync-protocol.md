# Contratto: protocollo di sincronizzazione

Obiettivo: nessuna perdita e nessun duplicato (FR-013, SC-003). Modello dati della coda in
[../data-model.md](../data-model.md) (OutboxEntry); motivazioni in [../research.md](../research.md) R5–R7.

## Attivazione del ciclo

Un ciclo parte (se non ne è già in corso uno) quando: l'app si apre; arriva l'evento `online`;
l'app torna visibile (`visibilitychange`); viene salvata/modificata/eliminata un'entità; l'utente
tocca il chip di sync. Senza rete o senza collegamento Google il ciclo non parte e lo stato resta
`in attesa (n)`.

## Ciclo

1. **Token**: se assente o scaduto → `requestAccessToken({ prompt: '' })`. Se serve interazione,
   stato `errore: riconnetti Google` e stop (la coda resta intatta).
2. **Lettura coda**: voci in ordine di `enqueuedAt`, raggruppate per scheda.
3. **Mappa ID**: per ogni scheda coinvolta, `GET values/{Scheda}!A2:A` → `id → numero di riga`.
4. **Upsert**: per le voci `upsert`, lettura dell'entità corrente dal DB e conversione in riga
   ([google-sheet.md](./google-sheet.md)):
   - ID presente → aggiornamento in `POST values:batchUpdate`;
   - ID assente → `POST values/{Scheda}!A1:append` (`insertDataOption=INSERT_ROWS`).
   Se l'entità non esiste più nel DB la voce è trattata come `delete`.
5. **Delete**: righe degli ID da eliminare ordinate per numero di riga decrescente e inviate in un
   `POST spreadsheets/{id}:batchUpdate` con una `deleteDimension` per riga, così le eliminazioni
   non spostano le righe ancora da eliminare. ID non trovato = già eliminato, successo.
6. **Conferma**: dopo ogni risposta 2xx, rimozione dal DB delle voci inviate **solo se** la
   loro `revision` non è cambiata nel frattempo, cioè l'entità non è stata modificata durante
   l'invio (altrimenti la voce resta per il ciclo successivo).
7. **Stato**: `allineato` con l'ora del ciclo, oppure `in attesa (n)` / `errore` con
   `lastError` per le voci rimaste.

Proprietà: ripetere un ciclo interrotto in qualsiasi punto produce lo stesso foglio (l'append
avviene solo per ID non presenti nella mappa riletta al passo 3).

**Limite noto**: se un `append` va a buon fine ma la risposta si perde, il ciclo successivo
rilegge gli ID e trova la riga, quindi aggiorna invece di aggiungere: nessun duplicato.

## Richieste non idempotenti

`values:append`, `spreadsheets:batchUpdate` (`deleteDimension`, `addSheet`) e `files.create` **non**
vengono ripetuti dal client HTTP su errore di rete o 5xx: non si sa se Google li abbia eseguiti, e
ripeterli duplicherebbe righe o cancellerebbe la riga sbagliata. La richiesta fallisce, la voce resta
in coda e il ciclo successivo rilegge la colonna `id` prima di decidere cosa scrivere. Il 429 si
ripete sempre (la richiesta è stata rifiutata senza essere eseguita). Le letture e
`values:batchUpdate` (scrittura su intervalli fissi) sono idempotenti e seguono il backoff.

## Errori

| Risposta | Azione |
|----------|--------|
| 401 | rinnovo del token, un solo nuovo tentativo; poi `errore: riconnetti Google` |
| 403 / 404 sul file | cartella o foglio eliminati o non accessibili → stato `errore: foglio non trovato`, flusso guidato di ricollegamento che ricrea il foglio e riaccoda tutte le entità |
| 429, 5xx, errore di rete | backoff esponenziale con jitter (1 s, 2 s, 4 s, 8 s, 16 s), poi stop del ciclo; `attempts` incrementato |
| 400 | errore di mappatura: voce marcata con `lastError`, le altre proseguono |

## Primo collegamento

1. `files.list` della cartella/spreadsheet con `appProperties` (vedi google-sheet.md).
2. Trovato → **ripristino** (passo seguente). Non trovato → `files.create` della cartella
   (`mimeType = application/vnd.google-apps.folder`) e dello spreadsheet
   (`mimeType = application/vnd.google-apps.spreadsheet`, `parents = [folderId]`), poi
   `spreadsheets:batchUpdate` per creare le schede, le intestazioni e il blocco della riga 1.
3. Accodamento di tutte le entità locali esistenti come `upsert`.

## Ripristino (nuovo dispositivo o reinstallazione)

1. `GET values:batchGet` delle quattro schede.
2. Validazione Zod di ogni riga; le righe non valide sono elencate all'utente e saltate.
3. DB locale vuoto → importazione completa. DB non vuoto → unione per `id`, vince
   `aggiornato_il` più recente; gli ID solo locali vengono accodati.
4. Nessuna voce di coda è creata per i record importati dal foglio.

## Endpoint usati

| Scopo | Metodo e percorso |
|-------|-------------------|
| Cerca file dell'app | `GET https://www.googleapis.com/drive/v3/files?q=…&fields=files(id,name,appProperties)` |
| Crea cartella / spreadsheet | `POST https://www.googleapis.com/drive/v3/files` |
| Crea schede e intestazioni, elimina righe | `POST https://sheets.googleapis.com/v4/spreadsheets/{id}:batchUpdate` |
| Leggi colonne ID / schede | `GET …/v4/spreadsheets/{id}/values/{range}` e `values:batchGet` |
| Aggiorna righe | `POST …/v4/spreadsheets/{id}/values:batchUpdate` (`valueInputOption=RAW`) |
| Aggiungi righe | `POST …/v4/spreadsheets/{id}/values/{Scheda}!A1:append` |

Tutte le chiamate usano `Authorization: Bearer <token>` con scope `drive.file`.
