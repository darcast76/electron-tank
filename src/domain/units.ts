/**
 * Conversioni intere e formattazione it-IT (research R8, contracts/domain-api.md).
 * Funzioni pure: nessun accesso all'orologio di sistema.
 */

export const TIME_ZONE = 'Europe/Rome';

const nf = (min: number, max: number) =>
  new Intl.NumberFormat('it-IT', {
    minimumFractionDigits: min,
    maximumFractionDigits: max,
    useGrouping: 'always',
  });

const NF_KWH = nf(1, 2);
const NF_EUR = nf(2, 2);
const NF_PRICE = nf(2, 4);
const NF_INT = nf(0, 0);

export const kWhToWh = (kWh: number): number => Math.round(kWh * 1000);

/** Costo in centesimi di `wh` Wh al prezzo `priceE4` (decimillesimi di €/kWh). */
export const homeCostCents = (wh: number, priceE4: number): number =>
  Math.round((wh * priceE4) / 100000);

/** Prezzo medio al kWh, in decimillesimi di euro, di un costo totale in centesimi. */
export const costPerKwhE4 = (costCents: number, wh: number): number =>
  wh > 0 ? Math.round((costCents * 100000) / wh) : 0;

export const formatKWh = (wh: number): string => NF_KWH.format(wh / 1000);

export const formatEuro = (cents: number): string =>
  (cents < 0 ? '−€' : '€') + NF_EUR.format(Math.abs(cents) / 100);

export const formatPriceE4 = (e4: number): string => `${NF_PRICE.format(e4 / 10000)} €/kWh`;

export const formatKm = (km: number): string => NF_INT.format(km);

export const formatDecimal = (value: number, digits: number): string =>
  nf(digits, digits).format(value);

/** "22,4", "22.4", "1.234,5" → numero; stringa vuota o non valida → null. */
export function parseDecimalIt(input: string): number | null {
  let s = input.trim().replace(/\s/g, '');
  if (s === '') return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** "12.940", "12 940", "12940" → 12940; decimali o testo → null. */
export function parseIntegerIt(input: string): number | null {
  const s = input.trim().replace(/[\s.]/g, '');
  if (!/^-?\d+$/.test(s)) return null;
  return Number(s);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO 8601 con l'offset locale del dispositivo, es. 2026-12-17T19:42:00+01:00. */
export function toIsoWithOffset(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/** Valore per `<input type="datetime-local">`. */
export function toLocalInputValue(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInputValue(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return '';
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  return toIsoWithOffset(new Date(y, mo - 1, d, h, mi, 0));
}

// Un solo formattatore: crearne uno per chiamata costa ~0,1 ms (plan.md, Performance Goals).
const ROME_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function romeParts(iso: string): Record<string, string> {
  const parts = ROME_PARTS.formatToParts(new Date(iso));
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

const monthCache = new Map<string, string>();

/** Mese di riferimento (YYYY-MM) nel fuso Europe/Rome. */
export function localMonthOf(iso: string): string {
  let m = monthCache.get(iso);
  if (m === undefined) {
    const p = romeParts(iso);
    m = `${p.year}-${p.month}`;
    if (monthCache.size > 20000) monthCache.clear();
    monthCache.set(iso, m);
  }
  return m;
}

/** "2026-12-17 19:42" nel fuso Europe/Rome (formato del foglio). */
export function formatRomeDateTime(iso: string): string {
  const p = romeParts(iso);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** "17 dic" nel fuso Europe/Rome. */
export function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat('it-IT', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' })
    .format(new Date(iso))
    .replace('.', '');
}

/** "2026-12" → "dicembre 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, 15)));
}

/** kWh/100 km con un decimale: 15.04 → "15,0". */
export const formatKWh100 = (v: number): string => formatDecimal(v, 1);

/** km/kWh con due decimali: 6.666 → "6,67". */
export const formatKmPerKwh = (v: number): string => formatDecimal(v, 2);

/** Costo al km in euro con tre decimali: 4.39 cent → "€0,044". */
export const formatEuroPerKm = (cents: number): string => `€${formatDecimal(cents / 100, 3)}`;

/** Data locale YYYY-MM-DD (fuso del dispositivo), per i campi data e i periodi personalizzati. */
export function toLocalDateValue(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
