/**
 * Barrel-length sweep: simulates one load at several barrel lengths and tabulates muzzle velocity,
 * peak and muzzle pressure and the powder burnt at the muzzle. Optionally calibrates the powder model
 * to a measured muzzle velocity at the load's own barrel length first (GRT's OBT-tool fit, which adjusts
 * k and Ba together), then sweeps with the fitted model.
 *
 *     node tools/ryland/barrel-sweep.ts <load.json> [--lengths 26,24,22] [--calibrate 2850fps|869m/s]
 *
 * Lengths are in inches. Fork-only tool (Ryland): a prototype of the sweep planned for the app.
 * Results are simulations, not load data: check every charge against published maker data.
 */
import { readFileSync } from 'node:fs';
import { calibrateToVelocity, grtTraditional } from '@gordons-legacy/engine';
import { parseLoad, type Load } from '@gordons-legacy/formats';

const INCH = 0.0254;
const FOOT = 0.3048;
const BAR = 1e5;
const PSI = 6894.757293168;

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

/** `2850fps`, `2850 fps`, `869m/s` or a bare number in m/s. */
function velocityInMetresPerSecond(text: string): number {
  const value = Number.parseFloat(text);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`not a velocity: ${text}`);
  return /fps|ft\/s/i.test(text) ? value * FOOT : value;
}

function withBarrelLength(load: Load, length: number): Load {
  return { ...load, barrel: { ...load.barrel, length } };
}

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith('--') && !/^[\d.,]+$/.test(arg) && !/fps|m\/s/i.test(arg));
if (!file) {
  console.error('Usage: barrel-sweep.ts <load.json> [--lengths 26,24,22] [--calibrate 2850fps]');
  process.exit(2);
}
const parsed = parseLoad(readFileSync(file, 'utf8'));
if (!parsed.ok) {
  console.error(parsed.issues.map((issue) => `${issue.severity}: ${issue.message}`).join('\n'));
  process.exit(1);
}
let load = parsed.value;
const lengths = (option(args, '--lengths') ?? '26,24,22').split(',').map((text) => Number.parseFloat(text));

const calibrate = option(args, '--calibrate');
if (calibrate !== undefined) {
  const target = velocityInMetresPerSecond(calibrate);
  const fit = calibrateToVelocity(load, target);
  if (!fit) {
    console.error('The load cannot be simulated, so it cannot be calibrated.');
    process.exit(1);
  }
  const before = load.propellant;
  const after = fit.load.propellant;
  console.log(
    `Calibrated to ${target.toFixed(1)} m/s (${(target / FOOT).toFixed(0)} fps) at ${(load.barrel.length / INCH).toFixed(1)}": ` +
      `k ${before.heatCapacityRatio.toFixed(4)} → ${after.heatCapacityRatio.toFixed(4)}, ` +
      `Ba ${before.burnModel.vivacity.toFixed(4)} → ${after.burnModel.vivacity.toFixed(4)}` +
      (fit.reached ? '' : ' (target NOT reached: GRT stops at ±4.5 % of k and Ba)'),
  );
  load = fit.load;
}

console.log(`${load.title}`);
console.log(`Charge ${(load.charge.mass / 0.00006479891).toFixed(1)} gr, powder at ${(load.charge.temperature - 273.15).toFixed(0)} °C\n`);
console.log('Barrel   Velocity            Peak pressure       Muzzle pressure   Burnt   Energy');
for (const inches of lengths) {
  const result = grtTraditional.simulate(withBarrelLength(load, inches * INCH));
  if (!result.ok) {
    console.log(`${inches.toFixed(1).padStart(5)}"  cannot be simulated: ${result.problems.map((p) => p.code).join(', ')}`);
    continue;
  }
  const shot = result.simulation;
  console.log(
    `${inches.toFixed(1).padStart(5)}"  ` +
      `${shot.muzzleVelocity.toFixed(1).padStart(6)} m/s ${(shot.muzzleVelocity / FOOT).toFixed(0).padStart(5)} fps  ` +
      `${(shot.maxPressure / BAR).toFixed(0).padStart(5)} bar ${(shot.maxPressure / PSI).toFixed(0).padStart(6)} psi  ` +
      `${(shot.muzzlePressure / BAR).toFixed(0).padStart(5)} bar ${(shot.muzzlePressure / PSI).toFixed(0).padStart(6)} psi  ` +
      `${(shot.burntFractionAtMuzzle * 100).toFixed(1).padStart(5)} %  ${shot.muzzleEnergy.toFixed(0).padStart(5)} J` +
      (shot.warnings.length ? `  warnings: ${shot.warnings.join(', ')}` : ''),
  );
}
console.log(
  '\nSimulated values, not load data. Pressure from this engine has read up to 22 % low on one powder model; ' +
    'use the velocity column for comparison only. Check every charge against published data from the powder or bullet maker.',
);
