import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { importGrtLoad, type Load } from '@gordons-legacy/formats';
import { describe, expect, it } from 'vitest';
import { grtInputs } from '../src/grt-traditional/inputs.ts';
import { DEFAULT_RESEARCH_OPTIONS, ResearchModel } from '../src/research/model.ts';
import { simulateResearch } from '../src/research/research-engine.ts';

/*
 * The research engine's pressure exponent (model.ts, ResearchOptions.pressureExponent): Vieille's law
 * dz/dt ∝ (p̄ / p₀)^α. The default α = 1 is the design's; a lower α slows the burn above one technical
 * atmosphere and speeds it below, which is what flattens the peak pressure's growth with the charge.
 */

function fixture(): Load {
  const path = fileURLToPath(new URL('../../formats/test/fixtures/cc0/loads/327_Federal_Magnum_by_dpeppe01_2022.12.12.grtload', import.meta.url));
  const result = importGrtLoad(readFileSync(path, 'utf8'));
  if (!result.ok) throw new Error('fixture');
  return result.value;
}

describe('the pressure exponent of the research burn law', () => {
  const load = fixture();
  const inputs = grtInputs(load);
  const atmosphere = 98066.5;

  it('leaves the burn rate as it was when α is 1 or not given', () => {
    const design = new ResearchModel(inputs, load.propellant.covolume, DEFAULT_RESEARCH_OPTIONS);
    const unspecified = new ResearchModel(inputs, load.propellant.covolume, { vivacityAveraging: false, covolume: false });
    expect(unspecified.burnRate(0.3, 2e8, 0.5)).toBe(design.burnRate(0.3, 2e8, 0.5));
    // α = 1: the rate is linear in the pressure.
    expect(design.burnRate(0.3, 2e8, 0.5)).toBeCloseTo(2 * design.burnRate(0.3, 1e8, 0.5), 12);
  });

  it('scales the rate by (p̄ / p₀)^α, so a lower α burns slower at gun pressures', () => {
    const design = new ResearchModel(inputs, load.propellant.covolume, DEFAULT_RESEARCH_OPTIONS);
    const slower = new ResearchModel(inputs, load.propellant.covolume, { vivacityAveraging: false, covolume: false, pressureExponent: 0.8 });
    const pressure = 2000 * atmosphere;
    expect(slower.burnRate(0.3, pressure, 0.5)).toBeCloseTo(design.burnRate(0.3, pressure, 0.5) * (pressure / atmosphere) ** -0.2, 12);
    // At one technical atmosphere every α gives the same rate.
    expect(slower.burnRate(0.3, atmosphere, 0.5)).toBeCloseTo(design.burnRate(0.3, atmosphere, 0.5), 12);
  });

  it('lowers the simulated peak pressure of a real load when α drops below 1', () => {
    const design = simulateResearch(load, DEFAULT_RESEARCH_OPTIONS);
    const slower = simulateResearch(load, { vivacityAveraging: false, covolume: false, pressureExponent: 0.8 });
    expect(design.ok && slower.ok).toBe(true);
    if (design.ok && slower.ok) {
      expect(slower.simulation.maxPressure).toBeLessThan(design.simulation.maxPressure);
      expect(slower.simulation.muzzleVelocity).toBeLessThan(design.simulation.muzzleVelocity);
    }
  });
});
