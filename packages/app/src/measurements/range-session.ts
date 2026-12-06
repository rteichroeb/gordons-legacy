import { ladderChargeMasses, type Load, type MeasuredCharge, type ShotGroup } from '@gordons-legacy/formats';
import type { GarminSession } from './garmin-fit.ts';
import { shotStatistics, type ShotStatistics } from './statistics.ts';

/**
 * A day at the range with one load: its charges (the ladder's rungs, or the load's own charge), the
 * chronograph strings fired with each, and the target groups. Strings are kept in the load's
 * measurements, in one series per day; groups in its shot groups, each tied to its charge.
 */

/** Two charge masses closer than a hundredth of a grain are the same charge. */
const SAME_CHARGE = 0.01 * 6.479891e-5;

export function sameCharge(first: number, second: number): boolean {
  return Math.abs(first - second) < SAME_CHARGE;
}

/** The charges to shoot, kg, lightest first: a ladder is worked up from its bottom. */
export function rangeCharges(load: Pick<Load, 'charge' | 'ladder'>): number[] {
  return ladderChargeMasses(load).reverse();
}

/** Every shot fired with a charge, in all the load's measurement series; undefined when none. */
export function measuredAt(load: Load, chargeMass: number): ShotStatistics | undefined {
  const velocities = load.measurements
    .flatMap((series) => series.charges)
    .filter((charge) => sameCharge(charge.chargeMass, chargeMass))
    .flatMap((charge) => charge.shots.map((shot) => shot.velocity));
  return shotStatistics(velocities);
}

/** The last target group shot with a charge, with its index in the load's groups. */
export function groupAt(load: Load, chargeMass: number): { group: ShotGroup; index: number } | undefined {
  const groups = load.shotGroups ?? [];
  for (let index = groups.length - 1; index >= 0; index--) {
    const group = groups[index]!;
    if (group.chargeMass !== undefined && sameCharge(group.chargeMass, chargeMass)) return { group, index };
  }
  return undefined;
}

/** The day a string was fired, YYYY-MM-DD in the device's time zone; today when the file has no times. */
export function sessionDay(session: GarminSession, today = new Date()): string {
  const time = session.shots.find((shot) => shot.time !== undefined)?.time ?? today;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
}

/** The title of a day's series: strings fired on the same day go together. */
export function rangeSeriesTitle(day: string): string {
  return `Range ${day}`;
}

/** The load with a chronograph string added for a charge, in the series of the day it was fired. */
export function withString(load: Load, chargeMass: number, session: GarminSession, fileName: string, today = new Date()): Load {
  const title = rangeSeriesTitle(sessionDay(session, today));
  const charge: MeasuredCharge = {
    label: fileName,
    note: fileName,
    chargeMass,
    showInReport: true,
    shots: session.shots.map((shot) => ({ velocity: shot.velocity, label: `Shot ${shot.number}`, note: '' })),
  };
  const existing = load.measurements.findIndex((series) => series.title === title);
  const measurements =
    existing < 0
      ? [...load.measurements, { title, showInReport: true, charges: [charge] }]
      : load.measurements.map((series, index) => (index === existing ? { ...series, charges: [...series.charges, charge] } : series));
  return { ...load, measurements };
}

/** A string read from a file, ready to be placed on a charge. */
export interface RangeString {
  fileName: string;
  session: GarminSession;
}

/**
 * Places strings on the charges that have none yet, lightest first, in the order they were fired: a
 * ladder is shot from its bottom up, one string per charge. Strings left over, when there are more
 * strings than charges without one, are returned apart rather than guessed onto a charge.
 */
export function placeStrings(load: Load, strings: RangeString[]): { placed: Array<RangeString & { chargeMass: number }>; leftOver: RangeString[] } {
  const firstShot = (entry: RangeString) => entry.session.shots.find((shot) => shot.time)?.time?.getTime() ?? Infinity;
  const ordered = [...strings].sort((first, second) => firstShot(first) - firstShot(second) || first.fileName.localeCompare(second.fileName));
  const open = rangeCharges(load).filter((chargeMass) => measuredAt(load, chargeMass) === undefined);
  return {
    placed: ordered.slice(0, open.length).map((entry, index) => ({ ...entry, chargeMass: open[index]! })),
    leftOver: ordered.slice(open.length),
  };
}
