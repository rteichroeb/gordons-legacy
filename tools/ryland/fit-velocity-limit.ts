/**
 * Fits a powder's burn model without measured pressures: to published velocities, plus the one pressure
 * fact a maker who prints no pressures still gives. Vihtavuori sets its maximum loads by piezo measurement
 * against the lower of the CIP and SAAMI limits, so an uncompressed maximum (no C or F flag) was stopped by
 * pressure, near the limit. Each such maximum adds a penalty when its simulated peak falls outside a band
 * of that limit (`--band`, default 0.90,1.00 of the limit; an assumption, reported as such).
 *
 *     node tools/ryland/fit-velocity-limit.ts vihtavuori loads/ryland/private/vihtavuori-rows.json N555
 *     node tools/ryland/fit-velocity-limit.ts hodgdon loads/ryland/private/hodgdon-rows.json H4350
 *       [--engine grt] [--params Ba,alpha] [--band 0.90,1.00] [--no-limit] [--cartridges "6.5 Creedmoor,.260 Rem."]
 *       [--check loads/ryland/fierce-fury-6.5cm-143-eldx-n555.json] [--write loads/ryland/fitted/n555.json]
 *
 * `hodgdon` is the method check: Hodgdon prints measured pressures, which are never fitted here, only
 * scored, so the report shows how well velocities and the limit alone predict real pressures. `--cartridges`
 * keeps only the listed GRT definitions. The report's slope is each row's velocity gain per grain from
 * start to maximum, simulated against published: it shows whether the model grows with charge as the
 * maker's rifles did. `--check`
 * simulates every measured charge of a load file with the fitted model, against the chronograph.
 * `--write` (GRT Traditional only) saves the fitted powder as a component file the app can import.
 *
 * Research engine R1 with Vieille's pressure exponent (alpha) by default; `--engine grt` uses GRT Traditional
 * (no alpha). Rows alternate between a training and a held-out half. Fork-only (Ryland), exploratory. Simulations against makers' tables; never load data.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { grtTraditional, simulateResearch, type Simulation } from '@gordons-legacy/engine';
import type { Load } from '@gordons-legacy/formats';
import { FOOT, GRAIN, INCH, PSI, cataloguePropellant, loadFromDefinitions } from './catalogue-load.ts';
import { hodgdonBullet, hodgdonCartridge } from './hodgdon-components.ts';
import { nelderMead } from './nelder-mead.ts';
import type { PublishedRow } from './parse-hodgdon.ts';
import type { VihtavuoriRow } from './parse-vihtavuori.ts';
import { pressureLimit } from './pressure-limit.ts';
import { vihtavuoriBullet, vihtavuoriCartridge } from './vihtavuori-components.ts';

type ParameterName = 'Ba' | 'alpha' | 'a0' | 'k';
/** Plausible ranges; a0 reaches 3 because GRT's N555 already has 1.63. */
const RANGES: Record<ParameterName, [number, number]> = { Ba: [0.05, 50], alpha: [0.4, 1.5], a0: [-1, 3], k: [1.15, 1.35] };

/** One published charge, simulated under the maker's test conditions. */
interface Point {
  row: string;
  which: 'start' | 'maximum';
  load: Load;
  /** Published velocity, ft/s. */
  velocity: number;
  /** Pa; set on uncompressed maxima only: the pressure limit the maker loaded to. */
  limit?: number;
  /** psi; set when the maker printed a measured pressure (scored, never fitted). */
  measured?: number;
}

const args = process.argv.slice(2);
const [source, file, powder] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if ((source !== 'vihtavuori' && source !== 'hodgdon') || !file || !powder) {
  console.error('Usage: fit-velocity-limit.ts vihtavuori|hodgdon <rows.json> <powder> [--engine grt] [--params Ba,alpha] [--band 0.90,1.00] [--no-limit] [--check <load.json>]');
  process.exit(2);
}
const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const names = (option('--params') ?? (option('--engine') === 'grt' ? 'Ba,k' : 'Ba,alpha')).split(',') as ParameterName[];
if (option('--engine') === 'grt' && names.includes('alpha')) { console.error('alpha needs the research engine'); process.exit(2); }
const [bandLow, bandHigh] = (option('--band') ?? '0.90,1.00').split(',').map(Number) as [number, number];
const useLimit = !args.includes('--no-limit');
const traditional = option('--engine') === 'grt';
const cartridges = option('--cartridges')?.split(',').map((c) => c.trim());
const base = cataloguePropellant(powder);

const points: Point[] = [];
const skipped = new Map<string, number>();
const skip = (reason: string) => skipped.set(reason, (skipped.get(reason) ?? 0) + 1);

if (source === 'vihtavuori') {
  const rows = (JSON.parse(readFileSync(file, 'utf8')) as { loads: VihtavuoriRow[] }).loads.filter((r) => r.powder === powder);
  for (const row of rows) {
    const caliber = vihtavuoriCartridge(row.cartridge);
    if (!caliber) { skip(`cartridge ${row.cartridge}`); continue; }
    if (cartridges && !cartridges.includes(caliber.name)) { skip('cartridge not selected'); continue; }
    const projectile = vihtavuoriBullet(row.bullet, row.bulletMass, caliber);
    if (typeof projectile === 'string') { skip(`bullet: ${projectile}`); continue; }
    const key = `${caliber.name} ${row.bulletMass} gr ${row.bullet}`;
    const build = (grains: number) => loadFromDefinitions({
      title: key, caliber, projectile, propellant: base, barrelLength: row.barrelLength * INCH, twistLength: row.twist * INCH,
      overallLength: row.col * INCH, chargeMass: grains * GRAIN,
    });
    points.push({ row: key, which: 'start', load: build(row.start.charge), velocity: row.start.velocity });
    const pressureLimited = !row.maximum.compressed && !row.maximum.caseFull;
    points.push({ row: key, which: 'maximum', load: build(row.maximum.charge), velocity: row.maximum.velocity, ...(pressureLimited ? { limit: pressureLimit(caliber) } : {}) });
  }
} else {
  const rows = (JSON.parse(readFileSync(file, 'utf8')) as { loads: PublishedRow[] }).loads.filter((r) => r.powder === powder && r.pressureUnit === 'PSI');
  for (const row of rows) {
    const caliber = hodgdonCartridge(row.cartridge);
    const projectile = hodgdonBullet(row.bullet, row.bulletDiameter);
    if (!caliber || !projectile) { skip(caliber ? 'bullet' : `cartridge ${row.cartridge}`); continue; }
    if (cartridges && !cartridges.includes(caliber.name)) { skip('cartridge not selected'); continue; }
    const key = `${caliber.name} ${row.bullet}`;
    const build = (grains: number) => loadFromDefinitions({
      title: key, caliber, projectile, propellant: base, barrelLength: row.barrelLength * INCH, twistLength: row.twist * INCH,
      overallLength: row.col * INCH, chargeMass: grains * GRAIN,
    });
    points.push({ row: key, which: 'start', load: build(row.start.charge), velocity: row.start.velocity, measured: row.start.pressure });
    points.push({
      row: key, which: 'maximum', load: build(row.maximum.charge), velocity: row.maximum.velocity, measured: row.maximum.pressure,
      ...(row.maximum.compressed ? {} : { limit: pressureLimit(caliber) }),
    });
  }
}

const rowKeys = [...new Set(points.map((p) => p.row))];
const training = new Set(rowKeys.filter((_, i) => i % 2 === 0));
console.log(`${powder} (${source}): ${rowKeys.length} rows, ${points.length} charges, ${points.filter((p) => p.limit).length} pressure-limited maxima; ${training.size} rows train, ${rowKeys.length - training.size} held out`);
for (const [reason, count] of [...skipped].sort((a, b) => b[1] - a[1])) console.log(`  skipped ${count}: ${reason}`);
console.log(`Engine: ${traditional ? 'GRT Traditional' : 'Research R1'}; fitting ${names.join(', ')}; ${useLimit ? `limit band ${bandLow} to ${bandHigh} of the limit` : 'velocities only'}`);

function withParameters(load: Load, values: number[]): { load: Load; alpha: number } {
  const propellant = { ...load.propellant, burnModel: { ...load.propellant.burnModel } };
  let alpha = 1;
  names.forEach((name, i) => {
    const value = values[i]!;
    if (name === 'Ba') propellant.burnModel.vivacity = value;
    else if (name === 'a0') propellant.burnModel.a0 = value;
    else if (name === 'k') propellant.heatCapacityRatio = value;
    else alpha = value;
  });
  return { load: { ...load, propellant }, alpha };
}
function simulate(load: Load, values: number[]): Simulation | undefined {
  const fitted = withParameters(load, values);
  const result = traditional ? grtTraditional.simulate(fitted.load)
    : simulateResearch(fitted.load, { vivacityAveraging: false, covolume: false, pressureExponent: fitted.alpha });
  return result.ok ? result.simulation : undefined;
}
/** Log distance of a pressure ratio outside [bandLow, bandHigh]; 0 inside. */
function bandResidual(ratio: number): number {
  const r = Math.log(ratio);
  return r > Math.log(bandHigh) ? r - Math.log(bandHigh) : r < Math.log(bandLow) ? r - Math.log(bandLow) : 0;
}
function objective(values: number[]): number {
  for (let i = 0; i < names.length; i++) { const [lo, hi] = RANGES[names[i]!]; if (values[i]! < lo || values[i]! > hi) return 1e3; }
  let sum = 0;
  for (const p of points) {
    if (!training.has(p.row)) continue;
    const shot = simulate(p.load, values);
    if (!shot) return 1e3;
    sum += Math.log(shot.muzzleVelocity / FOOT / p.velocity) ** 2;
    if (useLimit && p.limit) sum += bandResidual(shot.maxPressure / p.limit) ** 2;
  }
  return sum;
}

const percent = (x: number) => `${(100 * x).toFixed(1)} %`;
function stats(xs: number[]): string {
  if (!xs.length) return 'n/a';
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const rms = Math.sqrt(xs.reduce((a, b) => a + b * b, 0) / xs.length);
  return `mean ${percent(mean).padStart(7)}, RMS ${percent(rms).padStart(6)}, span ${percent(Math.min(...xs))} to ${percent(Math.max(...xs))} (${xs.length})`;
}
/** Prints the fit on both halves; returns the held-out half's figures in one line, for provenance. */
function report(label: string, values: number[]): string {
  console.log(`\n${label}: ${names.map((n, i) => `${n} ${values[i]!.toPrecision(4)}`).join(', ')}`);
  let heldOut = '';
  for (const half of ['training', 'held out'] as const) {
    const velocity: number[] = [], limitRatio: number[] = [], measuredStart: number[] = [], measuredMaximum: number[] = [], slope: number[] = [];
    const simulated = new Map<string, Array<{ point: Point; velocity: number }>>();
    for (const p of points) {
      if (training.has(p.row) !== (half === 'training')) continue;
      const shot = simulate(p.load, values);
      if (!shot) { console.log(`  ${p.row} ${p.which}: cannot be simulated`); continue; }
      velocity.push(shot.muzzleVelocity / FOOT / p.velocity - 1);
      simulated.set(p.row, [...(simulated.get(p.row) ?? []), { point: p, velocity: shot.muzzleVelocity / FOOT }]);
      if (p.limit) limitRatio.push(shot.maxPressure / p.limit);
      if (p.measured) (p.which === 'start' ? measuredStart : measuredMaximum).push(shot.maxPressure / PSI / p.measured - 1);
    }
    for (const pair of simulated.values()) {
      const [low, high] = [pair.find((e) => e.point.which === 'start'), pair.find((e) => e.point.which === 'maximum')];
      if (!low || !high) continue;
      const grains = (high.point.load.charge.mass - low.point.load.charge.mass) / GRAIN;
      if (grains > 0.5) slope.push((high.velocity - low.velocity) / (high.point.velocity - low.point.velocity) - 1);
    }
    console.log(`  ${half.padEnd(8)}  velocity error          ${stats(velocity)}`);
    console.log(`            slope (ft/s per grain)  ${stats(slope)}`);
    if (limitRatio.length) {
      const inBand = limitRatio.filter((r) => r >= bandLow && r <= bandHigh).length;
      console.log(`            limited maxima / limit  mean ${percent(limitRatio.reduce((a, b) => a + b, 0) / limitRatio.length)}, span ${percent(Math.min(...limitRatio))} to ${percent(Math.max(...limitRatio))}, ${inBand} of ${limitRatio.length} in the band`);
    }
    if (measuredStart.length) console.log(`            vs measured, start      ${stats(measuredStart)}\n            vs measured, maximum    ${stats(measuredMaximum)}`);
    if (half === 'held out') {
      const limitMean = limitRatio.length ? limitRatio.reduce((a, b) => a + b, 0) / limitRatio.length : Number.NaN;
      heldOut = `Held-out rows: velocity ${stats(velocity)}; slope ${stats(slope)}; uncompressed maxima at ${percent(limitMean)} of the limit on average`;
    }
  }
  return heldOut;
}
function check(path: string, values: number[]): void {
  const load = JSON.parse(readFileSync(path, 'utf8')) as Load;
  console.log(`\nCheck against ${path} (${(load.charge.temperature - 273.15).toFixed(1)} °C, capacity ${(load.cartridge.caseCapacity * 1e6).toFixed(3)} cm³):`);
  const fittedLoad = { ...load, propellant: { ...base, burnModel: { ...base.burnModel } } };
  for (const series of load.measurements) {
    for (const charge of series.charges) {
      const measured = charge.shots.reduce((s, shot) => s + shot.velocity, 0) / charge.shots.length / FOOT;
      const at = { ...fittedLoad, charge: { ...fittedLoad.charge, mass: charge.chargeMass } };
      const catalogueShot = simulate(at, names.map((n) => startValue(n)));
      const shot = simulate(at, values);
      if (!shot || !catalogueShot) { console.log(`  ${charge.label}: cannot be simulated`); continue; }
      const limit = pressureLimit(load.cartridge.definition!);
      console.log(`  ${charge.label.padEnd(8)} measured ${measured.toFixed(0)} ft/s; catalogue ${(catalogueShot.muzzleVelocity / FOOT).toFixed(0)} ft/s, fitted ${(shot.muzzleVelocity / FOOT).toFixed(0)} ft/s (${percent(shot.muzzleVelocity / FOOT / measured - 1)}); fitted peak ${(shot.maxPressure / PSI).toFixed(0)} psi = ${percent(shot.maxPressure / limit)} of the limit`);
    }
  }
}

function startValue(name: ParameterName): number {
  return name === 'Ba' ? base.burnModel.vivacity : name === 'a0' ? base.burnModel.a0 : name === 'k' ? base.heatCapacityRatio : 1;
}
const t0 = Date.now();
const start = names.map(startValue);
report('Catalogue model', start);
const scales = names.map((n, i) => (n === 'Ba' ? start[i]! * 0.3 : n === 'alpha' ? -0.15 : (RANGES[n][1] - RANGES[n][0]) * 0.05));
const fitted = nelderMead(objective, start, scales, 150).x;
const heldOut = report('Fitted model', fitted);
const checkPath = option('--check');
if (checkPath) check(checkPath, fitted);
const writePath = option('--write');
if (writePath) write(writePath, fitted, heldOut);

/**
 * Writes the fitted powder as a component file the app imports (the data repository's format), named so
 * it can't be mistaken for the maker's model, with how it was made in its provenance. GRT Traditional
 * only: the app's engines have no pressure exponent.
 */
function write(path: string, values: number[], heldOutFigures: string): void {
  if (!traditional) { console.error('--write needs --engine grt'); process.exit(2); }
  const date = new Date().toISOString().slice(0, 10);
  const { load } = withParameters(points[0]!.load, values);
  const fittedNames = names.map((n, i) => `${n} ${values[i]!.toPrecision(4)}`).join(', ');
  const method = `GRT Traditional; ${fittedNames} fitted to ${rowKeys.length} ${source === 'vihtavuori' ? 'Vihtavuori' : 'Hodgdon'} rows of ${powder}`
    + `${cartridges ? ` in ${cartridges.join(', ')}` : ''} (half held out): their velocities, and a band of ${bandLow} to ${bandHigh}`
    + ` of the lower of the CIP and SAAMI limits for each uncompressed maximum (${points.filter((p) => p.limit).length} of them).`
    + ` ${heldOutFigures}. On Hodgdon's H4350 rows the same method left about 10 % RMS error against measured pressures.`;
  const propellant = {
    ...load.propellant,
    product: `${base.product} (fork fit ${date})`,
    lot: `fitted to ${source === 'vihtavuori' ? 'Vihtavuori' : 'Hodgdon'} velocities and pressure limits`,
    info: { description: method, origin: 'tools/ryland/fit-velocity-limit.ts', createdBy: 'Ryland (fork)', createdOn: date, modifiedBy: '', modifiedOn: '' },
  };
  const document = {
    format: 'gordons-legacy.component', version: 1, kind: 'powder',
    provenance: {
      origin: 'Fork fit (Ryland), exploratory', source: source === 'vihtavuori' ? 'Vihtavuori Reloading Guide 2026, French edition (velocities only)' : 'Hodgdon Reloading Data Center',
      file: path.slice(path.lastIndexOf('/') + 1), author: 'Ryland (fork)', date, method,
      status: 'unverified: fitted without measured pressures; not load data',
    },
    value: propellant,
  };
  writeFileSync(path, `${JSON.stringify(document, null, 1)}\n`);
  console.log(`\nWrote ${path}: ${propellant.maker} ${propellant.product}`);
}
console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)} s. Simulations against makers' published rows; not load data.`);
