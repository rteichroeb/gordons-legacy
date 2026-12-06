import { expect, test } from 'vitest';
import { rungOpacity, selectedRung, type LadderShot } from '../src/components/ladder-view.ts';

const GRAIN = 6.479891e-5;
/** A ladder of four charges, 41.0 gr stepping down by 0.3 gr; the results don't matter here. */
const ladder = [41.0, 40.7, 40.4, 40.1].map((grains) => ({ mass: grains * GRAIN, result: { ok: false } })) as unknown as LadderShot[];

/**
 * As in GRT, a click on a rung brings it forward in the charts. The selection is kept by charge mass,
 * so that it survives a re-simulation; a charge the ladder no longer has falls back to the load's own.
 */
test('the selected rung is found by its charge mass, and falls back to the load\'s own charge', () => {
  expect(selectedRung(ladder, undefined)).toBe(0);
  expect(selectedRung(ladder, 40.4 * GRAIN)).toBe(2);
  expect(selectedRung(ladder, 39.0 * GRAIN)).toBe(0);
});

test('the rungs behind the selected one fade with their distance from it', () => {
  const selected = 2;
  const opacities = ladder.map((_, index) => (index === selected ? 1 : rungOpacity(index, selected, ladder.length)));
  expect(opacities[1]).toBeCloseTo(0.55);
  expect(opacities[3]).toBeCloseTo(0.55);
  expect(opacities[0]).toBeLessThan(opacities[1]!);
  expect(Math.min(...opacities)).toBeGreaterThanOrEqual(0.2);
});
