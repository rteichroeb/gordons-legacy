/**
 * Compares the GRT Traditional engine with a maker's published load table, under the maker's own test
 * conditions (their barrel, COL and charges): velocity and pressure at the starting and maximum charge,
 * then the same after fitting the powder model to the published maximum velocity (GRT's OBT-tool fit),
 * to see what a velocity calibration does to the pressure error.
 *
 *     node tools/ryland/compare-published.ts loads/ryland/private/hodgdon-published.json
 *
 * The table file is private (loads/ryland/private/ is git-ignored): makers' tables are not ours to
 * publish. Fork-only tool (Ryland). Simulations, not load data.
 */
import { readFileSync } from 'node:fs';
import { calibrateToVelocity, grtTraditional } from '@gordons-legacy/engine';
import type { Load } from '@gordons-legacy/formats';
import { FOOT, GRAIN, INCH, PSI, loadFromCatalogue } from './catalogue-load.ts';

interface PublishedCharge {
  charge: number;
  velocity: number;
  pressure: number;
}
interface PublishedLoad {
  cartridge: string;
  bullet: string;
  barrelLength: number;
  twist: number;
  powder: string;
  col: number;
  start: PublishedCharge;
  maximum: PublishedCharge;
}

/** The catalogue's names for the maker's. */
const BULLETS: Record<string, string> = { '143 GR. HDY ELD-X': 'ELD-X 2635' };

const file = process.argv[2];
if (!file) {
  console.error('Usage: compare-published.ts <published-table.json>');
  process.exit(2);
}
const table = JSON.parse(readFileSync(file, 'utf8')) as { loads: PublishedLoad[] };

function simulate(load: Load) {
  const result = grtTraditional.simulate(load);
  if (!result.ok) throw new Error(`cannot simulate: ${result.problems.map((p) => p.code).join(', ')}`);
  return result.simulation;
}

function row(label: string, published: PublishedCharge, load: Load): void {
  const shot = simulate(load);
  const velocity = shot.muzzleVelocity / FOOT;
  const pressure = shot.maxPressure / PSI;
  const dv = ((velocity - published.velocity) / published.velocity) * 100;
  const dp = ((pressure - published.pressure) / published.pressure) * 100;
  console.log(
    `  ${label.padEnd(26)} ${published.charge.toFixed(1).padStart(5)} gr  ` +
      `${velocity.toFixed(0).padStart(5)} vs ${published.velocity.toString().padStart(5)} ft/s (${dv >= 0 ? '+' : ''}${dv.toFixed(1)} %)  ` +
      `${pressure.toFixed(0).padStart(6)} vs ${published.pressure.toLocaleString('en-US').padStart(6)} psi (${dp >= 0 ? '+' : ''}${dp.toFixed(1)} %)` +
      (shot.warnings.length ? `  [${shot.warnings.join(', ')}]` : ''),
  );
}

for (const published of table.loads) {
  const bullet = BULLETS[published.bullet];
  if (!bullet) {
    console.log(`${published.cartridge} / ${published.bullet}: no catalogue bullet mapped, skipped`);
    continue;
  }
  const base = loadFromCatalogue({
    title: `${published.cartridge} ${published.bullet} ${published.powder} (maker's test barrel)`,
    cartridge: published.cartridge,
    bullet,
    powder: published.powder,
    barrelLength: published.barrelLength * INCH,
    twistLength: published.twist * INCH,
    overallLength: published.col * INCH,
    chargeMass: published.maximum.charge * GRAIN,
  });
  const withCharge = (grains: number): Load => ({ ...base, charge: { ...base.charge, mass: grains * GRAIN } });
  // m³ of water → grains: 1000 kg/m³, then kg → grains.
  const capacity = (base.cartridge.caseCapacity * 1000) / GRAIN;
  console.log(`\n${published.cartridge}, ${published.bullet}, ${published.powder}; ${published.barrelLength}" barrel, COL ${published.col}", catalogue case capacity ${capacity.toFixed(1)} gr H2O`);
  console.log('  Engine as published (uncalibrated):      simulated vs published');
  row('start', published.start, withCharge(published.start.charge));
  row('maximum', published.maximum, withCharge(published.maximum.charge));

  const fit = calibrateToVelocity(withCharge(published.maximum.charge), published.maximum.velocity * FOOT);
  if (!fit) continue;
  const k = fit.load.propellant.heatCapacityRatio;
  const ba = fit.load.propellant.burnModel.vivacity;
  console.log(
    `  After fitting k and Ba to the published maximum velocity (k ${base.propellant.heatCapacityRatio.toFixed(4)} → ${k.toFixed(4)}, ` +
      `Ba ${base.propellant.burnModel.vivacity.toFixed(4)} → ${ba.toFixed(4)}${fit.reached ? '' : '; NOT reached, ±4.5 % limit'}):`,
  );
  const fitted = (grains: number): Load => ({ ...fit.load, charge: { ...fit.load.charge, mass: grains * GRAIN } });
  row('start', published.start, fitted(published.start.charge));
  row('maximum', published.maximum, fitted(published.maximum.charge));
}
console.log('\nSimulated values against one maker\'s table; not load data. Check every charge against the maker\'s published data.');
