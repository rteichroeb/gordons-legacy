import type { MeasuredCharge } from '@gordons-legacy/formats';
import { shotStatistics } from './statistics.ts';

/**
 * Every shot of a string, one by one, with what can be worked out from it beside the velocity: when it
 * was fired and how long after the shot before (cooling between shots moves velocity), how far it is
 * from the string's mean, its kinetic energy with the load's bullet, and which shots are the string's
 * fastest and slowest (they make its extreme spread).
 */

/** One shot of a string, as the shot list shows it. */
export interface ShotDetail {
  /** The shot's place in the string, from 1. */
  number: number;
  /** Velocity, m/s. */
  velocity: number;
  /** Velocity minus the string's mean, m/s. */
  fromMean: number;
  /** Kinetic energy with the load's bullet, J: ½ m v². */
  energy: number;
  /** Measured peak pressure, Pa, when measured. */
  pressure?: number;
  /** When it was fired, when the chronograph recorded it. */
  time?: Date;
  /** Seconds since the shot before, when both have a time. */
  interval?: number;
  /** The string's fastest or slowest shot (the first of them, on a tie); undefined in a one-shot string. */
  extreme?: 'highest' | 'lowest';
  label: string;
  note: string;
}

/** A string's shots in detail, and when the string was fired. */
export interface StringDetails {
  shots: ShotDetail[];
  /** The first and last shot times, when the shots have times. */
  start?: Date;
  end?: Date;
  /**
   * Whether the chronograph's bullet weight (set on the device) differs from the load's bullet by more
   * than a tenth of a grain: the string may belong to another load.
   */
  bulletMismatch: boolean;
}

/** A tenth of a grain, kg: the device's weights are set in tenths. */
const BULLET_TOLERANCE = 0.1 * 6.479891e-5;

/** The string's shots in detail; `bulletMass` is the load's bullet, kg. */
export function stringDetails(charge: MeasuredCharge, bulletMass: number): StringDetails {
  const velocities = charge.shots.map((shot) => shot.velocity);
  const mean = shotStatistics(velocities)?.mean ?? 0;
  const highest = velocities.length > 1 ? velocities.indexOf(Math.max(...velocities)) : -1;
  const lowest = velocities.length > 1 ? velocities.indexOf(Math.min(...velocities)) : -1;
  const times = charge.shots.map((shot) => (shot.time ? new Date(shot.time) : undefined));
  const shots = charge.shots.map((shot, index): ShotDetail => {
    const time = times[index];
    const before = times[index - 1];
    return {
      number: index + 1,
      velocity: shot.velocity,
      fromMean: shot.velocity - mean,
      energy: 0.5 * bulletMass * shot.velocity ** 2,
      ...(shot.pressure === undefined ? {} : { pressure: shot.pressure }),
      ...(time ? { time } : {}),
      ...(time && before ? { interval: (time.getTime() - before.getTime()) / 1000 } : {}),
      ...(index === highest ? { extreme: 'highest' as const } : index === lowest ? { extreme: 'lowest' as const } : {}),
      label: shot.label,
      note: shot.note,
    };
  });
  const timed = times.filter((time): time is Date => time !== undefined);
  const deviceBullet = charge.chronograph?.bulletMass;
  return {
    shots,
    ...(timed.length > 0 ? { start: timed[0]!, end: timed.at(-1)! } : {}),
    bulletMismatch: deviceBullet !== undefined && Math.abs(deviceBullet - bulletMass) > BULLET_TOLERANCE,
  };
}

/** A duration in seconds as `m:ss`, or `h:mm:ss` from an hour. */
export function clockDuration(seconds: number): string {
  const whole = Math.round(Math.max(0, seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}
