import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseLoad, type Load } from '@gordons-legacy/formats';
import { describe, expect, test } from 'vitest';
import { readGarminFit, type GarminSession } from '../src/measurements/garmin-fit.ts';
import { groupAt, measuredAt, placeStrings, rangeCharges, rangeSeriesTitle, sessionDay, stringsAt, withString } from '../src/measurements/range-session.ts';

/*
 * Fork (Ryland): a day at the range with his Fierce Fury load, worked as a ladder, and the Garmin Xero
 * session files of 2026-12-05 (loads/ryland/).
 */
const GRAIN = 6.479891e-5;
const RYLAND = new URL('../../../loads/ryland/', import.meta.url);

const fury: Load = (() => {
  const result = parseLoad(readFileSync(fileURLToPath(new URL('fierce-fury-6.5cm-143-eldx-n555.json', RYLAND)), 'utf8'));
  if (!result.ok) throw new Error('fixture');
  // A ladder of 40.0, 40.5 and 41.0 gr, with no strings yet.
  return { ...result.value, charge: { ...result.value.charge, mass: 41.0 * GRAIN }, ladder: { steps: 3, massStep: 0.5 * GRAIN }, measurements: [], shotGroups: [] };
})();

function session(name: string): GarminSession {
  const bytes = readFileSync(fileURLToPath(new URL(`chrono/2026-12-05/raw/${name}`, RYLAND)));
  return readGarminFit(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))!;
}

const grains = (masses: number[]) => masses.map((mass) => Number((mass / GRAIN).toFixed(2)));

describe('a ladder at the range', () => {
  test('is shot from its lightest charge up', () => {
    expect(grains(rangeCharges(fury))).toEqual([40.0, 40.5, 41.0]);
  });

  test("a string goes into the series of the day it was fired, and the charge's figures follow", () => {
    const string = session('12-05-2026_10-11-54.fit');
    const load = withString(fury, 40.0 * GRAIN, string, '12-05-2026_10-11-54.fit');
    expect(load.measurements.map((series) => series.title)).toEqual([rangeSeriesTitle(sessionDay(string))]);
    const measured = measuredAt(load, 40.0 * GRAIN)!;
    expect(measured.count).toBe(5);
    expect(measured.mean / 0.3048).toBeCloseTo(2432.9, 0);
    expect(measuredAt(load, 40.5 * GRAIN)).toBeUndefined();
  });

  test('strings chosen together land on the charges without one, lightest first, in the order fired', () => {
    // Chosen out of order: the time of their first shot sorts them.
    const strings = ['12-05-2026_10-34-32.fit', '12-05-2026_10-11-54.fit', '12-05-2026_10-23-07.fit'].map((fileName) => ({ fileName, session: session(fileName) }));
    const { placed, leftOver } = placeStrings(fury, strings);
    expect(placed.map((entry) => [entry.fileName, grains([entry.chargeMass])[0]])).toEqual([
      ['12-05-2026_10-11-54.fit', 40.0],
      ['12-05-2026_10-23-07.fit', 40.5],
      ['12-05-2026_10-34-32.fit', 41.0],
    ]);
    expect(leftOver).toEqual([]);
  });

  test("a string more than the charges without one is left over, not guessed onto a charge", () => {
    const first = withString(fury, 40.0 * GRAIN, session('12-05-2026_10-11-54.fit'), 'a.fit');
    const strings = ['12-05-2026_10-23-07.fit', '12-05-2026_10-34-32.fit', '12-05-2026_10-47-30.fit'].map((fileName) => ({ fileName, session: session(fileName) }));
    const { placed, leftOver } = placeStrings(first, strings);
    expect(grains(placed.map((entry) => entry.chargeMass))).toEqual([40.5, 41.0]);
    expect(leftOver.map((entry) => entry.fileName)).toEqual(['12-05-2026_10-47-30.fit']);
  });

  test('a string added again is not doubled: its shot times and chronograph are filled in on the one already there', () => {
    const string = session('12-05-2026_10-11-54.fit');
    // As strings typed in or added before the app kept times: velocities only.
    const typed = withString(fury, 40.0 * GRAIN, string, 'typed');
    const bare = {
      ...typed,
      measurements: typed.measurements.map((series) => ({
        ...series,
        charges: series.charges.map(({ chronograph: _, ...charge }) => ({ ...charge, shots: charge.shots.map(({ time: __, ...shot }) => shot) })),
      })),
    };
    const { placed } = placeStrings(bare, [{ fileName: '12-05-2026_10-11-54.fit', session: string }]);
    expect(placed).toMatchObject([{ known: true }]);
    expect(grains([placed[0]!.chargeMass])).toEqual([40.0]);
    const again = withString(bare, placed[0]!.chargeMass, string, '12-05-2026_10-11-54.fit');
    const strings = stringsAt(again, 40.0 * GRAIN);
    expect(strings).toHaveLength(1);
    expect(strings[0]!.label).toBe('typed');
    expect(strings[0]!.shots[0]!.time).toBe('2026-12-05T16:12:35.000Z');
    expect(strings[0]!.chronograph).toMatchObject({ device: 'Garmin Xero C1 Pro', file: '12-05-2026_10-11-54.fit' });
  });

  test('a target group belongs to the charge it was shot with', () => {
    const group = { title: '40.5 gr', distance: 91.44, hits: [{ x: 0, y: 0 }, { x: 0.01, y: 0 }], note: '', chargeMass: 40.5 * GRAIN };
    const load = { ...fury, shotGroups: [group] };
    expect(groupAt(load, 40.5 * GRAIN)).toEqual({ group, index: 0 });
    expect(groupAt(load, 40.0 * GRAIN)).toBeUndefined();
  });
});
