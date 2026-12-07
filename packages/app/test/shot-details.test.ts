import type { MeasuredCharge } from '@gordons-legacy/formats';
import { describe, expect, test } from 'vitest';
import { clockDuration, stringDetails } from '../src/measurements/shot-details.ts';

/*
 * Fork (Ryland): the first string of his Fierce Fury ladder, 40.0 gr, as the Garmin Xero C1 Pro recorded
 * it on 2026-12-05 (loads/ryland/chrono/2026-12-05/raw/12-05-2026_10-11-54.fit): m/s, shot times in UTC.
 */
const GRAIN = 6.479891e-5;
const BULLET = 143 * GRAIN;
const fired: Array<[number, string]> = [
  [742.167, '2026-12-05T16:12:35.000Z'],
  [742.465, '2026-12-05T16:13:05.000Z'],
  [742.414, '2026-12-05T16:13:48.000Z'],
  [740.341, '2026-12-05T16:14:57.000Z'],
  [740.319, '2026-12-05T16:15:38.000Z'],
];
const string: MeasuredCharge = {
  label: '40.0 gr',
  note: '',
  chargeMass: 40 * GRAIN,
  showInReport: true,
  shots: fired.map(([velocity, time], index) => ({ velocity, time, label: `Shot ${index + 1}`, note: '' })),
  chronograph: { device: 'Garmin Xero C1 Pro', file: '12-05-2026_10-11-54.fit', bulletMass: BULLET },
};

describe("a string's shots one by one", () => {
  const details = stringDetails(string, BULLET);

  test('each shot is numbered, with its distance from the mean and its energy with the load’s bullet', () => {
    const mean = fired.reduce((sum, [velocity]) => sum + velocity, 0) / fired.length;
    expect(details.shots.map((shot) => shot.number)).toEqual([1, 2, 3, 4, 5]);
    expect(details.shots[0]!.fromMean).toBeCloseTo(742.167 - mean, 9);
    // ½ m v²: 143 gr at 742.167 m/s (2434.9 ft/s) is 2552 J (1882 ft·lbf: 143 × 2434.9² / 450 400).
    expect(details.shots[0]!.energy).toBeCloseTo(0.5 * BULLET * 742.167 ** 2, 9);
    expect(details.shots[0]!.energy).toBeCloseTo(2552.0, 0);
  });

  test('the fastest and slowest shots are marked: they make the extreme spread', () => {
    expect(details.shots.map((shot) => shot.extreme)).toEqual([undefined, 'highest', undefined, undefined, 'lowest']);
  });

  test('the time between shots and the span of the string come from the shot times', () => {
    expect(details.shots.map((shot) => shot.interval)).toEqual([undefined, 30, 43, 69, 41]);
    expect(details.start?.toISOString()).toBe('2026-12-05T16:12:35.000Z');
    expect(clockDuration((details.end!.getTime() - details.start!.getTime()) / 1000)).toBe('3:03');
  });

  test("a device bullet weight other than the load's is flagged, a tenth of a grain apart is not", () => {
    expect(details.bulletMismatch).toBe(false);
    expect(stringDetails(string, 143.05 * GRAIN).bulletMismatch).toBe(false);
    expect(stringDetails(string, 140 * GRAIN).bulletMismatch).toBe(true);
  });

  test('a string typed in, without times or device, still lists its shots', () => {
    const typed = { ...string, shots: string.shots.map(({ time: _, ...shot }) => shot) };
    delete (typed as Partial<MeasuredCharge>).chronograph;
    const plain = stringDetails(typed, BULLET);
    expect(plain.shots.every((shot) => shot.time === undefined && shot.interval === undefined)).toBe(true);
    expect(plain.start).toBeUndefined();
    expect(plain.bulletMismatch).toBe(false);
  });

  test('one shot has no extremes', () => {
    expect(stringDetails({ ...string, shots: string.shots.slice(0, 1) }, BULLET).shots[0]!.extreme).toBeUndefined();
  });
});

describe('durations as a clock', () => {
  test('minutes and seconds, hours from an hour', () => {
    expect(clockDuration(41)).toBe('0:41');
    expect(clockDuration(217)).toBe('3:37');
    expect(clockDuration(3725)).toBe('1:02:05');
  });
});
