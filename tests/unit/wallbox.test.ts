import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildEpisodes,
  matchEpisodes,
  normalizeRows,
  parseWallboxCsv,
  sessionKey,
  WALLBOX_GARAGE_V1,
} from '../../src/domain/wallbox';
import type { Charge, WallboxEpisode, WallboxSession } from '../../src/domain/types';
import { CHARGES } from '../fixtures/dataset-verifica';

const FILE = readFileSync('tests/fixtures/wallbox/rapporto-ricariche-esempio.csv', 'utf-8');
const local = (y: number, mo: number, d: number, h: number, mi: number) =>
  new Date(y, mo - 1, d, h, mi);
const at = (iso: string) => new Date(iso);

let sessions: WallboxSession[];
let episodes: WallboxEpisode[];
let negligible: WallboxSession[];

beforeAll(async () => {
  const parsed = parseWallboxCsv(FILE);
  expect(parsed.adapter?.id).toBe(WALLBOX_GARAGE_V1.id);
  const n = normalizeRows(parsed.rows, parsed.adapter!);
  expect(n.invalid).toEqual([]);
  sessions = n.sessions;
  ({ episodes, negligible } = await buildEpisodes(sessions));
});

const home = (id: string, when: Date, energyWh = 18000, p: Partial<Charge> = {}): Charge => ({
  ...CHARGES[0]!,
  id,
  at: when.toISOString(),
  odometerKm: 10000,
  energyWh,
  ...p,
});

const findEp = (y: number, mo: number, d: number, h: number, mi: number) =>
  episodes.find((e) => {
    const s = at(e.start);
    return (
      s.getTime() >= local(y, mo, d, h, mi).getTime() &&
      s.getTime() < local(y, mo, d, h, mi + 1).getTime()
    );
  })!;

describe('CSV della wallbox (contracts/wallbox-csv.md, fixture)', () => {
  it('parsing completo: 73 righe valide, 1.386.569 Wh', () => {
    expect(sessions).toHaveLength(73);
    expect(sessions.reduce((a, s) => a + s.energyWh, 0)).toBe(1386569);
    expect(at(sessions[0]!.start).getTime()).toBe(new Date(2024, 2, 20, 21, 4, 23).getTime());
  });

  it('5 sessioni trascurabili (48 Wh), 64 episodi da 1.386.521 Wh', () => {
    expect(negligible).toHaveLength(5);
    expect(negligible.reduce((a, s) => a + s.energyWh, 0)).toBe(48);
    expect(episodes).toHaveLength(64);
    expect(episodes.reduce((a, e) => a + e.energyWh, 0)).toBe(1386521);
  });

  it('unioni: 29/09 (3 sessioni), 30/09 (2), 13/10 → 16/10 con sessione di più giorni (2)', () => {
    const e1 = findEp(2023, 9, 29, 17, 6);
    expect(e1).toMatchObject({ sessions: 3, energyWh: 11446 });
    expect(at(e1.end).getTime()).toBe(new Date(2023, 8, 30, 6, 25, 15).getTime());
    expect(e1.sessionKeys).toHaveLength(3);
    expect(findEp(2023, 9, 30, 14, 27)).toMatchObject({ sessions: 2, energyWh: 17223 });
    const e3 = findEp(2023, 10, 13, 14, 27);
    expect(e3).toMatchObject({ sessions: 2, energyWh: 32864 });
    expect(at(e3.end).getTime()).toBe(new Date(2023, 9, 16, 5, 53, 32).getTime());
  });

  it('non unite: 16/10 16:02 (2.972 Wh) e 22:01 (23.091 Wh), distanti 3 h 36 min', () => {
    expect(findEp(2023, 10, 16, 16, 2)).toMatchObject({ sessions: 1, energyWh: 2972 });
    expect(findEp(2023, 10, 16, 22, 1)).toMatchObject({ sessions: 1, energyWh: 23091 });
  });

  it('chiave di sessione: 16 caratteri esadecimali, stabile', async () => {
    const s = sessions[0]!;
    const k = await sessionKey(s);
    expect(k).toMatch(/^[0-9a-f]{16}$/);
    expect(await sessionKey({ ...s })).toBe(k);
    expect(await sessionKey({ ...s, energyWh: s.energyWh + 1 })).not.toBe(k);
  });
});

describe('abbinamento con le ricariche di casa', () => {
  it('ricarica del 21/03/2024 alle 08:30 → episodio del 20/03 21:04, correzione a 13.102 Wh', () => {
    const c = home('c1', local(2024, 3, 21, 8, 30), 13000);
    const p = matchEpisodes(episodes, [c], new Set(), {
      baselineDate: null,
      homeChannelIds: ['casa'],
    });
    expect(p.corrections).toHaveLength(1);
    expect(p.corrections[0]).toMatchObject({ chargeId: 'c1', fromWh: 13000, toWh: 13102 });
    expect(p.unmatched).toHaveLength(63);
    expect(p.ambiguous).toEqual([]);
    expect(p.history).toEqual([]);
  });

  it('ricarica inserita durante la sessione o la sera dopo: stesso episodio; oltre 36 ore no', () => {
    const during = home('a', local(2024, 3, 20, 23, 0));
    const evening = home('b', local(2024, 3, 21, 19, 0));
    expect(
      matchEpisodes(episodes, [during], new Set(), { baselineDate: null, homeChannelIds: ['casa'] })
        .corrections[0]?.toWh,
    ).toBe(13102);
    expect(
      matchEpisodes(episodes, [evening], new Set(), {
        baselineDate: null,
        homeChannelIds: ['casa'],
      }).corrections[0]?.toWh,
    ).toBe(13102);
    const late = home('c', local(2024, 3, 23, 12, 0));
    const p = matchEpisodes(episodes, [late], new Set(), {
      baselineDate: null,
      homeChannelIds: ['casa'],
    });
    expect(p.corrections).toEqual([]);
    expect(p.notFound).toEqual([]); // fuori dal periodo coperto dal file
  });

  it('due ricariche per lo stesso episodio → ambiguo', () => {
    const a = home('a', local(2024, 3, 20, 23, 0));
    const b = home('b', local(2024, 3, 21, 8, 0));
    const p = matchEpisodes(episodes, [a, b], new Set(), {
      baselineDate: null,
      homeChannelIds: ['casa'],
    });
    expect(p.ambiguous).toHaveLength(1);
    expect(p.ambiguous[0]?.candidates.sort()).toEqual(['a', 'b']);
    expect(p.corrections).toEqual([]);
  });

  it('ricarica di casa senza episodio nel periodo del file → non trovata', () => {
    // 3 dicembre 2023 a mezzogiorno: l'episodio precedente è finito da oltre 36 ore
    const c = home('x', local(2023, 12, 3, 12, 0));
    const p = matchEpisodes(episodes, [c], new Set(), {
      baselineDate: null,
      homeChannelIds: ['casa'],
    });
    expect(p.notFound).toEqual(['x']);
  });

  it('episodi fino al punto zero → storico; ricariche non di casa ignorate', () => {
    const sc = home('sc', local(2024, 3, 21, 8, 30), 30000, { channelId: 'supercharger' });
    const p = matchEpisodes(episodes, [sc], new Set(), {
      baselineDate: '2023-12-31',
      homeChannelIds: ['casa'],
    });
    const histWh = p.history.reduce((a, e) => a + e.energyWh, 0);
    expect(p.history.length + p.unmatched.length).toBe(64);
    expect(p.history.every((e) => e.end < '2024-01-01')).toBe(true);
    expect(histWh).toBeGreaterThan(0);
    expect(p.corrections).toEqual([]);
  });

  it('reimport: episodi e ricariche già importati non producono nulla', () => {
    const imported = new Set(episodes.flatMap((e) => e.sessionKeys));
    const ep = findEp(2024, 3, 20, 21, 4);
    const c = home('c1', local(2024, 3, 21, 8, 30), ep.energyWh, {
      energySource: 'wallbox',
      wallboxSessionKey: ep.key,
    });
    const p = matchEpisodes(episodes, [c], imported, {
      baselineDate: null,
      homeChannelIds: ['casa'],
    });
    expect(p).toMatchObject({
      corrections: [],
      unmatched: [],
      ambiguous: [],
      history: [],
      alreadyImported: 64,
    });
  });
});

describe('righe non valide e formato', () => {
  it('righe non valide con motivo', () => {
    const csv = [
      'Inizio,Fine,Nome caricatore,Seriale,Autenticazione,Durata sessione,Tempo in carica,Energia erogata (kWh)',
      '20/03/2024 21:04:23,21/03/2024 07:14:08,G,S,A,1,1,"13,102"',
      '32/03/2024 21:04:23,21/03/2024 07:14:08,G,S,A,1,1,"13,102"',
      '21/03/2024 21:04:23,21/03/2024 07:14:08,G,S,A,1,1,"13,102"',
      '22/03/2024 21:04:23,23/03/2024 07:14:08,G,S,A,1,1,"-1"',
      '24/03/2024 21:04:23,25/03/2024 07:14:08,G,S,A,1,1,"150"',
      '26/03/2024 21:04:23,27/03/2024 07:14:08,G,S,A,1,1,',
    ].join('\n');
    const parsed = parseWallboxCsv(csv);
    const n = normalizeRows(parsed.rows, parsed.adapter!);
    expect(n.sessions).toHaveLength(1);
    expect(n.invalid.map((i) => i.line)).toEqual([3, 4, 5, 6, 7]);
  });

  it('intestazioni sconosciute: nessun adapter, elenco colonne per la mappatura manuale', () => {
    const parsed = parseWallboxCsv('Start;Stop;kWh\n2024-01-01 10:00;2024-01-01 12:00;5');
    expect(parsed.adapter).toBeNull();
    expect(parsed.headers).toEqual(['Start', 'Stop', 'kWh']);
  });

  it('storico ripristinato dal foglio (chiave sulla ricarica, wallboxImports vuota): niente doppioni', () => {
    const restored = episodes.map((e, n) =>
      home(`h${n}`, new Date(e.end), e.energyWh, {
        kind: 'history',
        odometerKm: null,
        levelPct: null,
        energySource: 'wallbox',
        wallboxSessionKey: e.key,
      }),
    );
    const p = matchEpisodes(episodes, restored, new Set(), {
      baselineDate: '2024-12-31',
      homeChannelIds: ['casa'],
    });
    expect(p.history).toEqual([]);
    expect(p.alreadyImported).toBe(64);
  });

  it('la chiave non dipende dal fuso orario del dispositivo', async () => {
    const s = sessions[0]!;
    const shifted = { ...s, start: `${s.start.slice(0, 19)}+00:00` };
    expect(await sessionKey(shifted)).toBe(await sessionKey(s));
  });
});
