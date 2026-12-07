import { ladderChargeMasses, type Load, type MeasuredCharge, type ShotGroup } from '@gordons-legacy/formats';
import { chronographSource, type GarminSession } from './garmin-fit.ts';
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

/** The strings fired with a charge, in all the load's measurement series, in the order they were added. */
export function stringsAt(load: Load, chargeMass: number): MeasuredCharge[] {
  return load.measurements
    .flatMap((series) => series.charges)
    .filter((charge) => sameCharge(charge.chargeMass, chargeMass) && charge.shots.length > 0);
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

/**
 * The load with a chronograph string added for a charge, in the series of the day it was fired. A string
 * the load already holds (the same velocities, from the same file or typed in before) is not added again:
 * the shot times and the device it came from are filled in on it instead.
 */
export function withString(load: Load, chargeMass: number, session: GarminSession, fileName: string, today = new Date()): Load {
  const existing = findString(load, session);
  if (existing) {
    return {
      ...load,
      measurements: load.measurements.map((series, seriesIndex) =>
        seriesIndex !== existing.series
          ? series
          : { ...series, charges: series.charges.map((charge, chargeIndex) => (chargeIndex === existing.charge ? withSession(charge, session, fileName) : charge)) },
      ),
    };
  }
  const title = rangeSeriesTitle(sessionDay(session, today));
  const charge: MeasuredCharge = withSession({ label: fileName, note: fileName, chargeMass, showInReport: true, shots: [] }, session, fileName);
  const index = load.measurements.findIndex((series) => series.title === title);
  const measurements =
    index < 0
      ? [...load.measurements, { title, showInReport: true, charges: [charge] }]
      : load.measurements.map((series, seriesIndex) => (seriesIndex === index ? { ...series, charges: [...series.charges, charge] } : series));
  return { ...load, measurements };
}

/** The charge's shots as the session gives them: velocity, time, number; the device it came from. */
function withSession(charge: MeasuredCharge, session: GarminSession, fileName: string): MeasuredCharge {
  return {
    ...charge,
    shots: session.shots.map((shot, index) => ({
      ...charge.shots[index],
      velocity: shot.velocity,
      ...(shot.time ? { time: shot.time.toISOString() } : {}),
      label: charge.shots[index]?.label ?? `Shot ${shot.number}`,
      note: charge.shots[index]?.note ?? '',
    })),
    chronograph: chronographSource(session, fileName),
  };
}

/** Velocities closer than this are the same reading: the file holds them to the mm/s. */
const SAME_VELOCITY = 0.0005;

/** Where the load already holds this string: a charge with the same velocities, in the same order. */
export function findString(load: Load, session: GarminSession): { series: number; charge: number; chargeMass: number } | undefined {
  for (const [seriesIndex, series] of load.measurements.entries()) {
    for (const [chargeIndex, charge] of series.charges.entries()) {
      if (
        charge.shots.length === session.shots.length &&
        charge.shots.every((shot, index) => Math.abs(shot.velocity - session.shots[index]!.velocity) < SAME_VELOCITY)
      ) {
        return { series: seriesIndex, charge: chargeIndex, chargeMass: charge.chargeMass };
      }
    }
  }
  return undefined;
}

/** A string read from a file, ready to be placed on a charge. */
export interface RangeString {
  fileName: string;
  session: GarminSession;
}

/**
 * Places strings on the charges that have none yet, lightest first, in the order they were fired: a
 * ladder is shot from its bottom up, one string per charge. A string the load already holds goes back on
 * its own charge (`known`), where its times are filled in. Strings left over, when there are more strings
 * than charges without one, are returned apart rather than guessed onto a charge.
 */
export function placeStrings(
  load: Load,
  strings: RangeString[],
): { placed: Array<RangeString & { chargeMass: number; known: boolean }>; leftOver: RangeString[] } {
  const firstShot = (entry: RangeString) => entry.session.shots.find((shot) => shot.time)?.time?.getTime() ?? Infinity;
  const ordered = [...strings].sort((first, second) => firstShot(first) - firstShot(second) || first.fileName.localeCompare(second.fileName));
  const known = ordered.flatMap((entry) => {
    const found = findString(load, entry.session);
    return found ? [{ ...entry, chargeMass: found.chargeMass, known: true }] : [];
  });
  const fresh = ordered.filter((entry) => !known.some((placed) => placed.fileName === entry.fileName));
  const open = rangeCharges(load).filter((chargeMass) => measuredAt(load, chargeMass) === undefined);
  return {
    placed: [...known, ...fresh.slice(0, open.length).map((entry, index) => ({ ...entry, chargeMass: open[index]!, known: false }))],
    leftOver: fresh.slice(open.length),
  };
}
