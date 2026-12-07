import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { garminSessionAsChronograph, readGarminFit } from '../src/measurements/garmin-fit.ts';

/*
 * Fork (Ryland): his Garmin Xero C1 Pro's session files of 2026-12-05, copied untouched off its USB
 * drive, and the table of every shot made from them at the time (loads/ryland/chrono/2026-12-05/).
 */
const SESSION = new URL('../../../loads/ryland/chrono/2026-12-05/', import.meta.url);
const GRAIN = 6.479891e-5;

function fit(name: string): ArrayBuffer {
  const bytes = readFileSync(fileURLToPath(new URL(`raw/${name}`, SESSION)));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/** The shots of all-shots.csv, by source file: m/s, in the order fired. */
const recorded = new Map<string, number[]>();
for (const line of readFileSync(fileURLToPath(new URL('all-shots.csv', SESSION)), 'utf8').trim().split('\n').slice(1)) {
  const cells = line.split(',');
  const file = cells[1]!;
  recorded.set(file, [...(recorded.get(file) ?? []), Number(cells[7])]);
}

describe("a Garmin Xero C1 Pro session file", () => {
  test.each([...recorded.keys()])('%s gives the shots recorded from it, to the thousandth of a m/s', (name) => {
    const session = readGarminFit(fit(name))!;
    expect(session.shots.map((shot) => shot.velocity)).toEqual(recorded.get(name));
  });

  test("gives each shot's number and time, and the bullet weight set on the device", () => {
    const session = readGarminFit(fit('12-05-2026_10-11-54.fit'))!;
    expect(session.shots.map((shot) => shot.number)).toEqual([1, 2, 3, 4, 5]);
    // FIT times are UTC. The session began at 16:11:54 UTC; the device named its file 10-11-54, so its
    // own clock ran at UTC−6, an hour off Edmonton's winter time (UTC−7). The first shot came 41 s later.
    expect(session.shots[0]!.time!.toISOString()).toBe('2026-12-05T16:12:35.000Z');
    expect(session.bulletMass! / GRAIN).toBeCloseTo(143.0, 6);
  });

  test('goes through the chronograph confirmation as one velocity column in m/s', () => {
    const table = garminSessionAsChronograph(readGarminFit(fit('12-05-2026_10-11-54.fit'))!, '12-05-2026_10-11-54.fit');
    expect(table).toMatchObject({ suggestedColumn: 0, statedUnit: 'm/s', columns: [{ values: [742.167, 742.465, 742.414, 740.341, 740.319] }] });
    expect(table.times?.[0]).toBe('2026-12-05T16:12:35.000Z');
    expect(table.source).toEqual({ device: 'Garmin Xero C1 Pro', file: '12-05-2026_10-11-54.fit', bulletMass: 143 * GRAIN });
  });

  test('names the device from its file header', () => {
    expect(readGarminFit(fit('12-05-2026_10-11-54.fit'))!.device).toBe('Garmin Xero C1 Pro');
  });
});

describe('a file that is not a whole session', () => {
  test('a truncated file is refused, not read in part', () => {
    const whole = fit('12-05-2026_10-11-54.fit');
    expect(readGarminFit(whole.slice(0, whole.byteLength - 40))).toBeUndefined();
  });

  test('a file of another kind is refused', () => {
    expect(readGarminFit(new TextEncoder().encode('Shot,Velocity\n1,2434.9\n').buffer)).toBeUndefined();
    expect(readGarminFit(new ArrayBuffer(4))).toBeUndefined();
  });
});
