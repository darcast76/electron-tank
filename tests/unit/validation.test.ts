import { describe, expect, it } from 'vitest';
import { validateCharge } from '../../src/domain/validation';
import { defaultSettings } from '../../src/domain/channels';
import type { Charge, ChargeDraft } from '../../src/domain/types';

const settings = defaultSettings('');
const NOW = new Date('2026-12-17T20:00:00+01:00');

const existing = (
  id: string,
  at: string,
  odometerKm: number | null,
  kind: Charge['kind'] = 'live',
): Charge => ({
  id,
  at,
  kind,
  odometerKm,
  energyWh: 20000,
  channelId: 'casa',
  levelPct: kind === 'live' ? 65 : null,
  costCents: null,
  energySource: 'manual',
  wallboxSessionKey: null,
  notes: '',
  createdAt: at,
  updatedAt: at,
});

const others = [
  existing('p', '2026-12-15T08:00:00+01:00', 12798),
  existing('n', '2026-12-19T08:00:00+01:00', 13100),
  existing('h', '2026-07-02T18:37:00+02:00', null, 'history'),
];

const draft = (p: Partial<ChargeDraft> = {}): ChargeDraft => ({
  at: '2026-12-17T19:42:00+01:00',
  kind: 'live',
  odometerKm: 12940,
  energyWh: 22400,
  channelId: 'casa',
  levelPct: 65,
  costCents: null,
  notes: '',
  ...p,
});

const fields = (r: { errors: { field: string }[] }) => r.errors.map((e) => e.field);

describe('validazione di una ricarica (FR-006, data-model.md Charge)', () => {
  it('ricarica corretta: nessun errore né avviso', () => {
    expect(validateCharge(draft(), others, settings, NOW)).toEqual({ errors: [], warnings: [] });
  });

  it('odometro inferiore al precedente rifiutato', () => {
    const r = validateCharge(draft({ odometerKm: 12700 }), others, settings, NOW);
    expect(fields(r)).toEqual(['odometerKm']);
    expect(r.errors[0]?.message).toContain('12.798');
  });

  it('odometro superiore alla ricarica successiva rifiutato', () => {
    expect(fields(validateCharge(draft({ odometerKm: 13200 }), others, settings, NOW))).toEqual([
      'odometerKm',
    ]);
  });

  it('odometro uguale al precedente = avviso', () => {
    const r = validateCharge(draft({ odometerKm: 12798 }), others, settings, NOW);
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.field)).toEqual(['odometerKm']);
  });

  it('salto oltre 2.000 km = avviso', () => {
    const r = validateCharge(draft({ odometerKm: 15000 }), [others[0]!], settings, NOW);
    expect(r.warnings.map((w) => w.field)).toEqual(['odometerKm']);
  });

  it('kWh oltre la capacità utile = avviso', () => {
    const r = validateCharge(draft({ energyWh: 80000 }), others, settings, NOW);
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.field)).toEqual(['energyWh']);
  });

  it('valori obbligatori e intervalli', () => {
    expect(fields(validateCharge(draft({ odometerKm: null }), others, settings, NOW))).toEqual([
      'odometerKm',
    ]);
    expect(fields(validateCharge(draft({ energyWh: 0 }), others, settings, NOW))).toEqual([
      'energyWh',
    ]);
    expect(fields(validateCharge(draft({ levelPct: 0 }), others, settings, NOW))).toEqual([
      'levelPct',
    ]);
    expect(fields(validateCharge(draft({ levelPct: 101 }), others, settings, NOW))).toEqual([
      'levelPct',
    ]);
    expect(fields(validateCharge(draft({ levelPct: null }), others, settings, NOW))).toEqual([]);
    expect(fields(validateCharge(draft({ channelId: 'boh' }), others, settings, NOW))).toEqual([
      'channelId',
    ]);
    expect(
      fields(validateCharge(draft({ notes: 'x'.repeat(501) }), others, settings, NOW)),
    ).toEqual(['notes']);
  });

  it('costo obbligatorio solo per i canali a prezzo variabile', () => {
    expect(
      fields(
        validateCharge(
          draft({ channelId: 'supercharger', costCents: null }),
          others,
          settings,
          NOW,
        ),
      ),
    ).toEqual(['costCents']);
    expect(
      fields(
        validateCharge(
          draft({ channelId: 'supercharger', costCents: 1760 }),
          others,
          settings,
          NOW,
        ),
      ),
    ).toEqual([]);
    expect(fields(validateCharge(draft({ costCents: 500 }), others, settings, NOW))).toEqual([
      'costCents',
    ]);
  });

  it('data futura oltre 5 minuti rifiutata, entro 5 minuti accettata', () => {
    expect(
      fields(validateCharge(draft({ at: '2026-12-17T20:10:00+01:00' }), [], settings, NOW)),
    ).toEqual(['at']);
    expect(
      fields(validateCharge(draft({ at: '2026-12-17T20:04:00+01:00' }), [], settings, NOW)),
    ).toEqual([]);
    expect(fields(validateCharge(draft({ at: 'ieri' }), [], settings, NOW))).toEqual(['at']);
  });

  it('le ricariche storiche (odometro nullo) non entrano nel controllo dell’odometro', () => {
    const onlyHistory = [existing('h', '2026-12-16T18:00:00+01:00', null, 'history')];
    expect(validateCharge(draft({ odometerKm: 50 }), onlyHistory, settings, NOW).errors).toEqual(
      [],
    );
  });

  it('la ricarica in modifica non si confronta con sé stessa', () => {
    const self = existing('me', '2026-12-17T19:42:00+01:00', 12940);
    expect(
      validateCharge(draft({ odometerKm: 12900 }), [...others, self], settings, NOW, 'me').errors,
    ).toEqual([]);
  });

  it('ricarica storica: niente odometro né livello', () => {
    const h = draft({
      kind: 'history',
      odometerKm: null,
      levelPct: null,
      channelId: 'electroverse',
      costCents: 3551,
    });
    expect(validateCharge(h, others, settings, NOW).errors).toEqual([]);
    expect(fields(validateCharge({ ...h, odometerKm: 100 }, others, settings, NOW))).toEqual([
      'odometerKm',
    ]);
  });

  it('ricarica storica dopo il punto zero rifiutata', () => {
    const h = draft({
      kind: 'history',
      odometerKm: null,
      levelPct: null,
      channelId: 'supercharger',
      costCents: 1760,
      at: '2026-12-10T10:00:00+01:00',
    });
    expect(
      validateCharge(h, [], settings, NOW, undefined, '2026-12-01').errors.map((e) => e.field),
    ).toEqual(['at']);
    expect(validateCharge(h, [], settings, NOW, undefined, '2026-12-10').errors).toEqual([]);
  });
});
