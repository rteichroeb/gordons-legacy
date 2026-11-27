/**
 * Fits one powder's burn model to many published rows at once: every row's starting and maximum
 * charge, velocity and pressure, each simulated under the maker's test conditions (their barrel, COL,
 * case and bullet; the catalogue's typical case capacity). Rows alternate between a training half and
 * a held-out half, so the report says how the fit does on rows it never saw.
 *
 *     node tools/ryland/fit-powder.ts loads/ryland/private/hodgdon-rows.json H4350 [--engine r1] [--covolume] [--params Ba,alpha] [--jacketed]
 *
 * `--jacketed` leaves out monolithic copper and partitioned bullets (GMX, CX, TSX, TTSX, LRX, E-Tip, A-Frame), whose
 * engraving the engines' fixed initial pressure does not describe; they are the usual outliers. Instead of leaving them
 * out, `psMono` (and `psJacketed`) in `--params` fit an initial pressure per construction class (bullet-class.ts).
 *
 * With `--engine r1` the research engine is used and `alpha` (Vieille's pressure exponent) may be
 * fitted; otherwise GRT Traditional with its coefficients. Fork-only (Ryland), exploratory. Results are
 * simulations against one maker's tables; never load data.
 */
import { readFileSync } from 'node:fs';
import { grtTraditional, simulateResearch, type Simulation } from '@gordons-legacy/engine';
import type { Load } from '@gordons-legacy/formats';
import { FOOT, GRAIN, INCH, PSI, ROOM_TEMPERATURE, cataloguePropellant } from './catalogue-load.ts';
import { bulletClass, type BulletClass } from './bullet-class.ts';
import { hodgdonBullet, hodgdonCartridge } from './hodgdon-components.ts';
import type { PublishedRow } from './parse-hodgdon.ts';

type ParameterName = 'Ba' | 'k' | 'a0' | 'z1' | 'alpha' | 'psMono' | 'psJacketed';
/** Initial pressures in Pa: GRT's manual says 250 bar for jacketed rifle bullets; solids are allowed up to 1,500 bar. */
const RANGES: Record<ParameterName, [number, number]> = {
  Ba: [0.05, 50], k: [1.15, 1.35], a0: [-1, 1.5], z1: [0.2, 0.95], alpha: [0.4, 1.5], psMono: [5e6, 150e6], psJacketed: [5e6, 80e6],
};

interface Point { row: PublishedRow; load: Load; which: 'start' | 'maximum'; velocity: number; pressure: number; class: BulletClass }

const args = process.argv.slice(2);
const [file, powder] = args.filter((a) => !a.startsWith('--'));
if (!file || !powder) { console.error('Usage: fit-powder.ts <rows.json> <powder> [--engine r1] [--covolume] [--params Ba,alpha]'); process.exit(2); }
const research = args.includes('--engine') && args[args.indexOf('--engine') + 1] === 'r1';
const covolume = args.includes('--covolume');
const jacketedOnly = args.includes('--jacketed');
const MONOLITHIC = /\b(GMX|CX|TSX|TTSX|LRX|E-TIP|AFRAME)\b/;
const names = (args.includes('--params') ? args[args.indexOf('--params') + 1]! : research ? 'Ba,alpha' : 'Ba,k').split(',') as ParameterName[];
if (names.includes('alpha') && !research) { console.error('alpha needs --engine r1'); process.exit(2); }

const table = JSON.parse(readFileSync(file, 'utf8')) as { loads: PublishedRow[] };
const base = cataloguePropellant(powder);

/** Every usable row as two points, with the load built for the maker's conditions. */
const points: Point[] = [];
const skipped: string[] = [];
for (const row of table.loads.filter((r) => r.powder === powder && r.pressureUnit === 'PSI')) {
  if (jacketedOnly && MONOLITHIC.test(row.bullet)) { skipped.push(`${row.cartridge} / ${row.bullet} (monolithic or partitioned)`); continue; }
  const caliber = hodgdonCartridge(row.cartridge);
  const bullet = hodgdonBullet(row.bullet, row.bulletDiameter);
  if (!caliber || !bullet) { skipped.push(`${row.cartridge} / ${row.bullet}${caliber ? '' : ' (cartridge)'}${bullet ? '' : ' (bullet)'}`); continue; }
  if (!caliber.rifling || !caliber.caseDimensions || caliber.typicalCaseCapacity === undefined) { skipped.push(`${row.cartridge} (definition incomplete)`); continue; }
  const load: Load = {
    format: 'gordons-legacy.load', schemaVersion: 1, title: `${row.cartridge} ${row.bullet} ${row.powder}`,
    cartridge: {
      name: caliber.name, grooveDiameter: caliber.rifling.grooveDiameter, effectiveBoreArea: caliber.rifling.effectiveBoreArea,
      maxPressure: caliber.maxPressure, pressureMeasurementMethod: 'Piezo CIP', caseLength: caliber.caseDimensions.caseLength,
      caseCapacity: caliber.typicalCaseCapacity, overallLength: row.col * INCH, sebertFactor: caliber.sebertFactor, shotshell: false, definition: caliber,
    },
    barrel: { name: 'maker test barrel', length: row.barrelLength * INCH, twistLength: row.twist * INCH, gasLeaks: [] },
    projectile: bullet, propellant: base, charge: { mass: row.maximum.charge * GRAIN, temperature: ROOM_TEMPERATURE },
    measurements: [], notes: [], pictures: [],
  };
  for (const which of ['start', 'maximum'] as const) {
    const p = row[which];
    points.push({ row, load: { ...load, charge: { ...load.charge, mass: p.charge * GRAIN } }, which, velocity: p.velocity, pressure: p.pressure, class: bulletClass(bullet) });
  }
}
const rows = [...new Set(points.map((p) => p.row))];
const training = new Set(rows.filter((_, i) => i % 2 === 0));
const monolithicRows = rows.filter((r) => points.find((p) => p.row === r)!.class === 'monolithic').length;
console.log(`${powder}: ${rows.length} rows usable (${points.length} points; ${monolithicRows} rows monolithic), ${training.size} rows train, ${rows.length - training.size} held out; ${skipped.length} rows skipped`);
for (const s of skipped) console.log(`  skipped: ${s}`);
console.log(`Engine: ${research ? `Research R1${covolume ? ' with covolume' : ''}` : 'GRT Traditional'}; fitting ${names.join(', ')}`);

function withParameters(load: Load, values: number[], cls: BulletClass): { load: Load; alpha: number } {
  const propellant = { ...load.propellant, burnModel: { ...load.propellant.burnModel } };
  const projectile = { ...load.projectile };
  let alpha = 1;
  names.forEach((n, i) => {
    const v = values[i]!;
    if (n === 'psMono') { if (cls === 'monolithic') projectile.shotStartPressure = v; }
    else if (n === 'psJacketed') { if (cls === 'jacketed') projectile.shotStartPressure = v; }
    else if (n === 'Ba') propellant.burnModel.vivacity = v;
    else if (n === 'k') propellant.heatCapacityRatio = v;
    else if (n === 'a0') propellant.burnModel.a0 = v;
    else if (n === 'z1') propellant.burnModel.z1 = v;
    else alpha = v;
  });
  return { load: { ...load, propellant, projectile }, alpha };
}
function simulate(load: Load, alpha: number): Simulation | undefined {
  const r = research ? simulateResearch(load, { vivacityAveraging: false, covolume, pressureExponent: alpha }) : grtTraditional.simulate(load);
  return r.ok ? r.simulation : undefined;
}
function residuals(point: Point, values: number[]): [number, number] | undefined {
  const { load, alpha } = withParameters(point.load, values, point.class);
  const shot = simulate(load, alpha);
  if (!shot) return undefined;
  return [Math.log(shot.muzzleVelocity / FOOT / point.velocity), Math.log(shot.maxPressure / PSI / point.pressure)];
}
function objective(values: number[]): number {
  for (let i = 0; i < names.length; i++) { const [lo, hi] = RANGES[names[i]!]; if (values[i]! < lo || values[i]! > hi) return 1e3; }
  let sum = 0;
  for (const p of points) {
    if (!training.has(p.row)) continue;
    const r = residuals(p, values);
    if (!r) return 1e3;
    sum += r[0] ** 2 + r[1] ** 2;
  }
  return sum;
}
function nelderMead(f: (x: number[]) => number, start: number[], scales: number[], iterations: number): number[] {
  const n = start.length;
  let simplex = [start, ...start.map((_, i) => start.map((v, j) => (i === j ? v + scales[j]! : v)))];
  let values = simplex.map(f);
  for (let it = 0; it < iterations; it++) {
    const order = values.map((_, i) => i).sort((a, b) => values[a]! - values[b]!);
    simplex = order.map((i) => simplex[i]!); values = order.map((i) => values[i]!);
    const spread = Math.abs(values[n]! - values[0]!);
    if (spread < 1e-7 * Math.max(1e-9, values[0]!)) break;
    const centroid = Array.from({ length: n }, (_, j) => simplex.slice(0, n).reduce((s, p) => s + p[j]!, 0) / n);
    const worst = simplex[n]!;
    const reflect = centroid.map((c, j) => 2 * c - worst[j]!);
    const fr = f(reflect);
    if (fr < values[0]!) {
      const expand = centroid.map((c, j) => 3 * c - 2 * worst[j]!);
      const fe = f(expand);
      [simplex[n], values[n]] = fe < fr ? [expand, fe] : [reflect, fr];
    } else if (fr < values[n - 1]!) [simplex[n], values[n]] = [reflect, fr];
    else {
      const outside = fr < values[n]!;
      const contract = centroid.map((c, j) => c + 0.5 * ((outside ? reflect[j]! : worst[j]!) - c));
      const fc = f(contract);
      if (fc < (outside ? fr : values[n]!)) [simplex[n], values[n]] = [contract, fc];
      else for (let i = 1; i <= n; i++) { simplex[i] = simplex[0]!.map((b, j) => b + 0.5 * (simplex[i]![j]! - b)); values[i] = f(simplex[i]!); }
    }
  }
  return simplex[values.indexOf(Math.min(...values))]!;
}

function report(label: string, values: number[]): void {
  const stats = { train: { v: [] as number[], p: [] as number[] }, test: { v: [] as number[], p: [] as number[] } };
  const byClass: Record<BulletClass, number[]> = { jacketed: [], monolithic: [] };
  const worst: Array<{ text: string; size: number }> = [];
  for (const p of points) {
    const r = residuals(p, values);
    const bucket = training.has(p.row) ? stats.train : stats.test;
    if (!r) { worst.push({ text: `${p.row.cartridge} ${p.row.bullet} ${p.which}: cannot be simulated`, size: 1e9 }); continue; }
    bucket.v.push(r[0]); bucket.p.push(r[1]); byClass[p.class].push(r[1]);
    worst.push({ text: `${p.row.cartridge} ${p.row.bullet} ${p.which}: velocity ${(100 * (Math.exp(r[0]) - 1)).toFixed(1)} %, pressure ${(100 * (Math.exp(r[1]) - 1)).toFixed(1)} %`, size: Math.abs(r[1]) });
  }
  const summary = (xs: number[]) => {
    if (!xs.length) return 'n/a';
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const rms = Math.sqrt(xs.reduce((a, b) => a + b * b, 0) / xs.length);
    return `mean ${(100 * (Math.exp(mean) - 1)).toFixed(1).padStart(6)} %, RMS ${(100 * rms).toFixed(1).padStart(5)} %, span ${(100 * (Math.exp(Math.min(...xs)) - 1)).toFixed(0)} to ${(100 * (Math.exp(Math.max(...xs)) - 1)).toFixed(0)} %`;
  };
  console.log(`\n${label}`);
  console.log(`  ${names.map((n, i) => `${n} ${n.startsWith('ps') ? `${(values[i]! / 1e5).toFixed(0)} bar` : values[i]!.toPrecision(4)}`).join(', ')}`);
  console.log(`  training  velocity ${summary(stats.train.v)}\n            pressure ${summary(stats.train.p)}`);
  console.log(`  held out  velocity ${summary(stats.test.v)}\n            pressure ${summary(stats.test.p)}`);
  console.log(`  pressure by class  jacketed ${summary(byClass.jacketed)}\n                     monolithic ${summary(byClass.monolithic)}`);
  worst.sort((a, b) => b.size - a.size);
  console.log('  worst pressure residuals:'); for (const w of worst.slice(0, 4)) console.log(`    ${w.text}`);
}

const start = names.map((n) => n === 'Ba' ? base.burnModel.vivacity : n === 'k' ? base.heatCapacityRatio : n === 'a0' ? base.burnModel.a0 : n === 'z1' ? base.burnModel.z1 : n === 'psMono' || n === 'psJacketed' ? 25e6 : 1);
const t0 = Date.now();
report('Catalogue model', start);
console.log(`  (${((Date.now() - t0) / 1000).toFixed(1)} s for one pass)`);
const scales = names.map((n, i) => n === 'Ba' ? start[i]! * 0.5 : n === 'alpha' ? -0.15 : n === 'psMono' ? 20e6 : n === 'psJacketed' ? 5e6 : (RANGES[n][1] - RANGES[n][0]) * 0.05);
const fitted = nelderMead(objective, start, scales, 120);
report('Fitted model', fitted);
console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)} s. Simulations against one maker's published rows; not load data.`);
