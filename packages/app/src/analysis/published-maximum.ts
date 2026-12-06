import type { Load } from '@gordons-legacy/formats';

/** A hundredth of a grain, kg. */
const TOLERANCE = 0.01 * 6.479891e-5;

/**
 * Whether a charge is above the maker's published maximum the user entered for the load
 * (`charge.publishedMaximum`). A hundredth of a grain of tolerance: a ladder rung computed by repeated
 * subtraction can land a hair above a maximum it equals.
 */
export function abovePublishedMaximum(mass: number, load: Pick<Load, 'charge'>): boolean {
  const maximum = load.charge.publishedMaximum;
  return maximum !== undefined && mass > maximum + TOLERANCE;
}
